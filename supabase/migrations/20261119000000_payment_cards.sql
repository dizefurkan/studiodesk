-- Payment cards (Benefit-style partner cards): a student who pays per visit through a card
-- the studio is reimbursed for by the card company, instead of buying packages.
--  * payment_cards: the card definition with the contract settings of the studio.
--  * students.payment_card_id: how the student pays NOW (null = packages). Past visits keep
--    their own snapshot, so switching back and forth never rewrites history.
--  * attendances: a card visit has no package; it carries the card and the fee of that day.
--  * cash_transactions.attendance_id: an "instant" card visit is income on the day it happens;
--    deleting the attendance removes that income.
-- Idempotent.

CREATE TABLE IF NOT EXISTS public.payment_cards (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name                     VARCHAR(255) NOT NULL,
  visit_fee                NUMERIC(10, 2) NOT NULL CHECK (visit_fee >= 0),
  -- Absent students whose card was scanned anyway still count as a visit
  count_scanned_absent     BOOLEAN NOT NULL DEFAULT false,
  -- 'instant': income the day of the visit. 'periodic': builds up as a receivable (later phase)
  settlement_mode          TEXT NOT NULL DEFAULT 'instant' CHECK (settlement_mode IN ('instant', 'periodic')),
  -- When the instructor's share is counted: at the visit, or once the card company has paid
  earnings_timing          TEXT NOT NULL DEFAULT 'visit' CHECK (earnings_timing IN ('visit', 'collection')),
  deleted_at               TIMESTAMPTZ,
  deleted_by               UUID REFERENCES public.profiles(id),
  created_at               TIMESTAMPTZ DEFAULT now(),
  updated_at               TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_cards_org_id     ON public.payment_cards(organization_id);
CREATE INDEX IF NOT EXISTS idx_payment_cards_deleted_at ON public.payment_cards(deleted_at);
CREATE INDEX IF NOT EXISTS idx_payment_cards_deleted_by ON public.payment_cards(deleted_by);

DROP TRIGGER IF EXISTS update_payment_cards_updated_at ON public.payment_cards;
CREATE TRIGGER update_payment_cards_updated_at BEFORE UPDATE ON public.payment_cards
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.payment_cards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payment_cards: members read" ON public.payment_cards;
DROP POLICY IF EXISTS "payment_cards: managers insert" ON public.payment_cards;
DROP POLICY IF EXISTS "payment_cards: managers update" ON public.payment_cards;
CREATE POLICY "payment_cards: members read" ON public.payment_cards FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids()));
CREATE POLICY "payment_cards: managers insert" ON public.payment_cards FOR INSERT TO authenticated
  WITH CHECK (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager'])));
CREATE POLICY "payment_cards: managers update" ON public.payment_cards FOR UPDATE TO authenticated
  USING      (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager'])))
  WITH CHECK (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager'])));

-- Students: the card they pay with now
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS payment_card_id UUID REFERENCES public.payment_cards(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_students_payment_card_id ON public.students(payment_card_id);

-- Attendances: package OR card
ALTER TABLE public.attendances ALTER COLUMN student_package_id DROP NOT NULL;
ALTER TABLE public.attendances
  ADD COLUMN IF NOT EXISTS payment_card_id UUID REFERENCES public.payment_cards(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS visit_fee NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS card_scanned BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_attendances_payment_card_id ON public.attendances(payment_card_id);
ALTER TABLE public.attendances DROP CONSTRAINT IF EXISTS attendances_package_or_card;
ALTER TABLE public.attendances ADD CONSTRAINT attendances_package_or_card
  CHECK (student_package_id IS NOT NULL OR payment_card_id IS NOT NULL);
COMMENT ON COLUMN public.attendances.visit_fee    IS 'Card visits: the fee of the card on the day of the visit';
COMMENT ON COLUMN public.attendances.card_scanned IS 'Card visits: the card was scanned, so the visit is billable (deduct_credits mirrors it)';

-- Cash register: income created by a card visit
ALTER TABLE public.cash_transactions
  ADD COLUMN IF NOT EXISTS attendance_id UUID REFERENCES public.attendances(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_cash_transactions_attendance_id ON public.cash_transactions(attendance_id);
ALTER TABLE public.cash_transactions DROP CONSTRAINT IF EXISTS cash_transactions_category_check;
ALTER TABLE public.cash_transactions ADD CONSTRAINT cash_transactions_category_check CHECK (category IN (
  -- income
  'package_sale', 'card_visit', 'private_lesson', 'event', 'product_sale', 'rental',
  -- expense
  'rent', 'utilities', 'instructor_payment', 'salary', 'equipment', 'cleaning', 'marketing', 'tax', 'maintenance',
  -- both
  'other'
));

-- Course profitability: a card visit's value is its fee (package lessons keep their value)
CREATE OR REPLACE FUNCTION public.course_profitability(
  p_organization_id UUID,
  p_from DATE,
  p_to DATE,
  p_branch_id UUID DEFAULT NULL
)
RETURNS TABLE (
  course_id UUID,
  course_name TEXT,
  branch_name TEXT,
  dance_type_name TEXT,
  session_count BIGINT,
  present_count BIGINT,
  credit_count BIGINT,
  revenue NUMERIC,
  instructor_cost NUMERIC
)
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  WITH s AS (
    SELECT cs.id, cs.course_id
    FROM public.course_sessions cs
    JOIN public.courses c  ON c.id = cs.course_id
    JOIN public.branches b ON b.id = c.branch_id
    WHERE b.organization_id = p_organization_id
      AND cs.session_date BETWEEN p_from AND p_to
      AND (p_branch_id IS NULL OR c.branch_id = p_branch_id)
  ),
  paid AS (
    SELECT t.student_package_id, SUM(t.amount) AS amount
    FROM public.cash_transactions t
    JOIN public.branches b ON b.id = t.branch_id
    WHERE b.organization_id = p_organization_id
      AND t.type = 'income' AND t.student_package_id IS NOT NULL
    GROUP BY t.student_package_id
  ),
  lv AS (
    SELECT sp.id, COALESCE(paid.amount, p.price) / NULLIF(p.total_credits, 0) AS value
    FROM public.student_packages sp
    JOIN public.packages p ON p.id = sp.package_id
    LEFT JOIN paid ON paid.student_package_id = sp.id
    WHERE p.organization_id = p_organization_id
  ),
  att AS (
    SELECT s.course_id,
           COUNT(DISTINCT s.id)                          AS sessions,
           COUNT(*) FILTER (WHERE a.is_present)          AS present,
           COUNT(*) FILTER (WHERE a.deduct_credits)      AS credits,
           SUM(COALESCE(lv.value, a.visit_fee)) FILTER (WHERE a.deduct_credits) AS revenue
    FROM s
    JOIN public.attendances a ON a.session_id = s.id
    LEFT JOIN lv ON lv.id = a.student_package_id
    GROUP BY s.course_id
  ),
  cost AS (
    SELECT x.course_id, SUM(x.amount) AS amount
    FROM (
      SELECT s.course_id, e.amount
      FROM s JOIN public.instructor_earnings e ON e.session_id = s.id
      UNION ALL
      SELECT s.course_id, j.amount
      FROM s JOIN public.instructor_adjustments j ON j.source_session_id = s.id
      WHERE j.organization_id = p_organization_id
    ) x
    GROUP BY x.course_id
  )
  SELECT c.id,
         c.name::TEXT,
         b.name::TEXT,
         d.name::TEXT,
         COALESCE(att.sessions, 0),
         COALESCE(att.present, 0),
         COALESCE(att.credits, 0),
         ROUND(COALESCE(att.revenue, 0), 2),
         COALESCE(cost.amount, 0)
  FROM public.courses c
  JOIN public.branches b    ON b.id = c.branch_id
  JOIN public.dance_types d ON d.id = c.dance_type_id
  LEFT JOIN att  ON att.course_id = c.id
  LEFT JOIN cost ON cost.course_id = c.id
  WHERE b.organization_id = p_organization_id
    AND (p_branch_id IS NULL OR c.branch_id = p_branch_id)
    AND (c.deleted_at IS NULL OR att.sessions > 0 OR cost.amount IS NOT NULL);
$$;
