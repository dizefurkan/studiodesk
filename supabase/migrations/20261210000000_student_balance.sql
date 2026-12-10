-- Student balance (bakiye): money and lessons kept apart.
--  * Money a student pays goes to their balance (and the cash register).
--  * A package is bought from the balance; its price is stored on the package, so a lesson's
--    value (instructor pay) no longer depends on finding the cash entry.
--  * A package may be started on debt (balance goes negative) or given as a gift (price 0).
-- The balance is the sum of the entries. Deleting a cash entry deletes the deposit it made,
-- so the balance always matches the money actually received.
-- Reads: members of the organization; writes through server actions. Idempotent.

ALTER TABLE public.student_packages ADD COLUMN IF NOT EXISTS price NUMERIC(10, 2) CHECK (price IS NULL OR price >= 0);
ALTER TABLE public.student_packages ADD COLUMN IF NOT EXISTS is_gift BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.student_packages.price IS 'What the student was charged for this package (0 for a gift); null for packages sold before the balance existed';

CREATE TABLE IF NOT EXISTS public.student_balance_entries (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  student_id          UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  -- deposit: money in · purchase: package bought (negative) · gift: package given (0)
  -- refund: money paid back (negative) · adjustment: manual correction (either sign)
  kind                TEXT NOT NULL CHECK (kind IN ('deposit', 'purchase', 'gift', 'refund', 'adjustment')),
  amount              NUMERIC(10, 2) NOT NULL,
  student_package_id  UUID REFERENCES public.student_packages(id) ON DELETE SET NULL,
  cash_transaction_id UUID REFERENCES public.cash_transactions(id) ON DELETE CASCADE,
  note                VARCHAR(500),
  created_by          UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'deposit' AND amount > 0) OR
    (kind IN ('purchase', 'refund') AND amount <= 0) OR
    (kind = 'gift' AND amount = 0) OR
    kind = 'adjustment'
  )
);
CREATE INDEX IF NOT EXISTS idx_student_balance_entries_student ON public.student_balance_entries(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_student_balance_entries_org     ON public.student_balance_entries(organization_id);
CREATE INDEX IF NOT EXISTS idx_student_balance_entries_sp      ON public.student_balance_entries(student_package_id);
CREATE INDEX IF NOT EXISTS idx_student_balance_entries_cash    ON public.student_balance_entries(cash_transaction_id);
CREATE INDEX IF NOT EXISTS idx_student_balance_entries_by      ON public.student_balance_entries(created_by);

ALTER TABLE public.student_balance_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "student_balance_entries: members read" ON public.student_balance_entries;
CREATE POLICY "student_balance_entries: members read" ON public.student_balance_entries FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids()));
-- Writes go through server actions (service role)

-- Cash register: money loaded to a student's balance, and money paid back from it
ALTER TABLE public.cash_transactions DROP CONSTRAINT IF EXISTS cash_transactions_category_check;
ALTER TABLE public.cash_transactions ADD CONSTRAINT cash_transactions_category_check CHECK (category IN (
  -- income
  'package_sale', 'card_visit', 'pre_registration', 'balance_topup', 'private_lesson', 'event', 'product_sale', 'rental',
  -- expense
  'rent', 'utilities', 'instructor_payment', 'balance_refund', 'salary', 'equipment', 'cleaning', 'marketing', 'tax', 'maintenance',
  -- both
  'other'
));
