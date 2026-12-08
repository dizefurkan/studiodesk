-- Planned classes (Ön kayıt / deneme sınıfı): a class the studio plans to open on a date
-- ("Salsa başlangıç, 23 Aralık") and the people waiting for it, each with where they stand:
--   confirmed   - wants to enroll
--   deposit     - paid the pre-registration fee (recorded in the cash register)
--   maybe       - might start on that date
--   other_date  - waiting for another date / time
--   cancelled   - dropped out
-- A person is a lead (CRM) or an existing student. When the class opens it is linked to the
-- real course. Reads: owners, managers and staff; writes through server actions. Idempotent.

CREATE TABLE IF NOT EXISTS public.planned_classes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id       UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  dance_type_id   UUID REFERENCES public.dance_types(id) ON DELETE SET NULL,
  name            TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  start_date      DATE,
  -- Free text: "Salı-Perşembe 20:00"
  schedule_note   VARCHAR(200),
  capacity        INTEGER CHECK (capacity IS NULL OR capacity > 0),
  deposit_amount  NUMERIC(10, 2) CHECK (deposit_amount IS NULL OR deposit_amount >= 0),
  status          TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'opened', 'cancelled')),
  -- The real course once the class has opened
  course_id       UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  notes           TEXT CHECK (notes IS NULL OR char_length(notes) <= 4000),
  created_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_planned_classes_org        ON public.planned_classes(organization_id, start_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_planned_classes_branch_id  ON public.planned_classes(branch_id);
CREATE INDEX IF NOT EXISTS idx_planned_classes_dance_type ON public.planned_classes(dance_type_id);
CREATE INDEX IF NOT EXISTS idx_planned_classes_course_id  ON public.planned_classes(course_id);
CREATE INDEX IF NOT EXISTS idx_planned_classes_created_by ON public.planned_classes(created_by);

DROP TRIGGER IF EXISTS update_planned_classes_updated_at ON public.planned_classes;
CREATE TRIGGER update_planned_classes_updated_at BEFORE UPDATE ON public.planned_classes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.planned_class_entries (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  planned_class_id    UUID NOT NULL REFERENCES public.planned_classes(id) ON DELETE CASCADE,
  lead_id             UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  student_id          UUID REFERENCES public.students(id) ON DELETE CASCADE,
  status              TEXT NOT NULL DEFAULT 'confirmed'
                      CHECK (status IN ('confirmed', 'deposit', 'maybe', 'other_date', 'cancelled')),
  status_changed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- "other_date": what they are waiting for ("Ocak sonu", "hafta sonu grubu")
  preferred_note      VARCHAR(200),
  deposit_amount      NUMERIC(10, 2) CHECK (deposit_amount IS NULL OR deposit_amount >= 0),
  deposit_paid_at     TIMESTAMPTZ,
  cash_transaction_id UUID REFERENCES public.cash_transactions(id) ON DELETE SET NULL,
  note                VARCHAR(500),
  created_by          UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((lead_id IS NOT NULL) <> (student_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_planned_class_entries_lead    ON public.planned_class_entries(planned_class_id, lead_id) WHERE lead_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_planned_class_entries_student ON public.planned_class_entries(planned_class_id, student_id) WHERE student_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_planned_class_entries_org        ON public.planned_class_entries(organization_id);
CREATE INDEX IF NOT EXISTS idx_planned_class_entries_lead_id    ON public.planned_class_entries(lead_id);
CREATE INDEX IF NOT EXISTS idx_planned_class_entries_student_id ON public.planned_class_entries(student_id);
CREATE INDEX IF NOT EXISTS idx_planned_class_entries_cash_id    ON public.planned_class_entries(cash_transaction_id);
CREATE INDEX IF NOT EXISTS idx_planned_class_entries_created_by ON public.planned_class_entries(created_by);

DROP TRIGGER IF EXISTS update_planned_class_entries_updated_at ON public.planned_class_entries;
CREATE TRIGGER update_planned_class_entries_updated_at BEFORE UPDATE ON public.planned_class_entries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Pre-registration fee as a cash register income category
ALTER TABLE public.cash_transactions DROP CONSTRAINT IF EXISTS cash_transactions_category_check;
ALTER TABLE public.cash_transactions ADD CONSTRAINT cash_transactions_category_check CHECK (category IN (
  -- income
  'package_sale', 'card_visit', 'pre_registration', 'private_lesson', 'event', 'product_sale', 'rental',
  -- expense
  'rent', 'utilities', 'instructor_payment', 'salary', 'equipment', 'cleaning', 'marketing', 'tax', 'maintenance',
  -- both
  'other'
));

-- Lead timeline entry for planned-class changes
ALTER TABLE public.lead_activities DROP CONSTRAINT IF EXISTS lead_activities_type_check;
ALTER TABLE public.lead_activities ADD CONSTRAINT lead_activities_type_check CHECK (type IN (
  'note', 'call', 'whatsapp', 'instagram', 'meeting', 'status_change', 'payment_promise', 'message', 'converted',
  'planned_class'
));

ALTER TABLE public.planned_classes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planned_class_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "planned_classes: crm members read" ON public.planned_classes;
CREATE POLICY "planned_classes: crm members read" ON public.planned_classes FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff'])));

DROP POLICY IF EXISTS "planned_class_entries: crm members read" ON public.planned_class_entries;
CREATE POLICY "planned_class_entries: crm members read" ON public.planned_class_entries FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff'])));
-- Writes go through server actions (service role)
