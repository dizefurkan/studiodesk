-- CRM: leads (people who may become students), their activity timeline, follow-up reminders
-- and payment promises ("I'll pay on the 15th": a lead before enrolling, or an enrolled student).
--  * students.email becomes optional: leads from Instagram / WhatsApp rarely have one.
--  * phone_key (last 10 digits) on leads and students finds the same person typed differently.
--  * Reads: owners, managers and staff of the organization. Writes go through server actions
--    (service role, scoped to the organization). Instructors don't see the CRM.
-- Idempotent.

ALTER TABLE public.students ALTER COLUMN email DROP NOT NULL;

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS phone_key TEXT
  GENERATED ALWAYS AS (NULLIF(right(regexp_replace(COALESCE(phone, ''), '\D', '', 'g'), 10), '')) STORED;
CREATE INDEX IF NOT EXISTS idx_students_org_phone_key ON public.students(organization_id, phone_key);

-- =====================================================================
-- LEADS
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.leads (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id                UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  first_name               VARCHAR(255) NOT NULL CHECK (char_length(btrim(first_name)) >= 1),
  last_name                VARCHAR(255),
  phone                    VARCHAR(30),
  email                    VARCHAR(255),
  instagram                VARCHAR(100),
  source                   TEXT NOT NULL DEFAULT 'other'
                           CHECK (source IN ('instagram', 'whatsapp', 'meta_ads', 'google', 'website',
                                             'referral', 'walk_in', 'phone', 'other')),
  -- Campaign / ad / post the lead came from
  source_detail            VARCHAR(120),
  referred_by_student_id   UUID REFERENCES public.students(id) ON DELETE SET NULL,
  interested_dance_type_id UUID REFERENCES public.dance_types(id) ON DELETE SET NULL,
  interested_course_id     UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  status                   TEXT NOT NULL DEFAULT 'new'
                           CHECK (status IN ('new', 'contacted', 'interested', 'trial', 'payment_pending', 'won', 'lost')),
  status_changed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  lost_reason              TEXT CHECK (lost_reason IN ('price', 'schedule', 'location', 'no_answer',
                                                       'went_elsewhere', 'not_interested', 'other')),
  trial_date               DATE,
  trial_course_id          UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  trial_attended           BOOLEAN,
  last_contact_at          TIMESTAMPTZ,
  -- The student record the lead became (or was merged into)
  student_id               UUID REFERENCES public.students(id) ON DELETE SET NULL,
  converted_at             TIMESTAMPTZ,
  notes                    TEXT,
  phone_key                TEXT GENERATED ALWAYS AS
                           (NULLIF(right(regexp_replace(COALESCE(phone, ''), '\D', '', 'g'), 10), '')) STORED,
  created_by               UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at               TIMESTAMPTZ,
  deleted_by               UUID REFERENCES public.profiles(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_leads_org_status        ON public.leads(organization_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_leads_org_phone_key     ON public.leads(organization_id, phone_key);
CREATE INDEX IF NOT EXISTS idx_leads_org_email         ON public.leads(organization_id, lower(email));
CREATE INDEX IF NOT EXISTS idx_leads_branch_id         ON public.leads(branch_id);
CREATE INDEX IF NOT EXISTS idx_leads_referred_by       ON public.leads(referred_by_student_id);
CREATE INDEX IF NOT EXISTS idx_leads_dance_type_id     ON public.leads(interested_dance_type_id);
CREATE INDEX IF NOT EXISTS idx_leads_course_id         ON public.leads(interested_course_id);
CREATE INDEX IF NOT EXISTS idx_leads_trial_course_id   ON public.leads(trial_course_id);
CREATE INDEX IF NOT EXISTS idx_leads_student_id        ON public.leads(student_id);
CREATE INDEX IF NOT EXISTS idx_leads_created_by        ON public.leads(created_by);
CREATE INDEX IF NOT EXISTS idx_leads_deleted_by        ON public.leads(deleted_by);

DROP TRIGGER IF EXISTS update_leads_updated_at ON public.leads;
CREATE TRIGGER update_leads_updated_at BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =====================================================================
-- LEAD_ACTIVITIES (timeline: calls, messages, meetings, notes, status changes)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.lead_activities (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id         UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  type            TEXT NOT NULL CHECK (type IN ('note', 'call', 'whatsapp', 'instagram', 'meeting',
                                                'status_change', 'payment_promise', 'message', 'converted')),
  body            TEXT CHECK (body IS NULL OR char_length(body) <= 4000),
  data            JSONB,
  created_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lead_activities_lead_created ON public.lead_activities(lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_activities_org_id       ON public.lead_activities(organization_id);
CREATE INDEX IF NOT EXISTS idx_lead_activities_created_by   ON public.lead_activities(created_by);

-- =====================================================================
-- LEAD_REMINDERS ("call back on …")
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.lead_reminders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id         UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  due_at          TIMESTAMPTZ NOT NULL,
  note            VARCHAR(500),
  done_at         TIMESTAMPTZ,
  done_by         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lead_reminders_org_open  ON public.lead_reminders(organization_id, due_at) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_lead_reminders_lead_id   ON public.lead_reminders(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_reminders_done_by   ON public.lead_reminders(done_by);
CREATE INDEX IF NOT EXISTS idx_lead_reminders_created_by ON public.lead_reminders(created_by);

DROP TRIGGER IF EXISTS update_lead_reminders_updated_at ON public.lead_reminders;
CREATE TRIGGER update_lead_reminders_updated_at BEFORE UPDATE ON public.lead_reminders
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =====================================================================
-- PAYMENT_PROMISES (a lead or a student said they will pay on a date)
-- Collecting it sells the package (student_packages + cash income) and links the sale here.
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.payment_promises (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id          UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  lead_id            UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  student_id         UUID REFERENCES public.students(id) ON DELETE CASCADE,
  package_id         UUID REFERENCES public.packages(id) ON DELETE SET NULL,
  amount             NUMERIC(10, 2) CHECK (amount IS NULL OR amount >= 0),
  due_date           DATE NOT NULL,
  note               VARCHAR(500),
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  paid_at            TIMESTAMPTZ,
  student_package_id UUID REFERENCES public.student_packages(id) ON DELETE SET NULL,
  created_by         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (lead_id IS NOT NULL OR student_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_payment_promises_org_open   ON public.payment_promises(organization_id, due_date) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_payment_promises_branch_id  ON public.payment_promises(branch_id);
CREATE INDEX IF NOT EXISTS idx_payment_promises_lead_id    ON public.payment_promises(lead_id);
CREATE INDEX IF NOT EXISTS idx_payment_promises_student_id ON public.payment_promises(student_id);
CREATE INDEX IF NOT EXISTS idx_payment_promises_package_id ON public.payment_promises(package_id);
CREATE INDEX IF NOT EXISTS idx_payment_promises_sp_id      ON public.payment_promises(student_package_id);
CREATE INDEX IF NOT EXISTS idx_payment_promises_created_by ON public.payment_promises(created_by);

DROP TRIGGER IF EXISTS update_payment_promises_updated_at ON public.payment_promises;
CREATE TRIGGER update_payment_promises_updated_at BEFORE UPDATE ON public.payment_promises
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =====================================================================
-- Messages to leads
-- =====================================================================
ALTER TABLE public.message_logs
  ADD COLUMN IF NOT EXISTS lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_message_logs_lead_id ON public.message_logs(lead_id);

ALTER TABLE public.message_templates DROP CONSTRAINT IF EXISTS message_templates_category_check;
ALTER TABLE public.message_templates ADD CONSTRAINT message_templates_category_check
  CHECK (category IN ('payment_reminder', 'event', 'announcement', 'birthday', 'class_invite', 'lead_followup', 'other'));

-- =====================================================================
-- RLS
-- =====================================================================
ALTER TABLE public.leads            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_activities  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_reminders   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_promises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "leads: crm members read" ON public.leads;
CREATE POLICY "leads: crm members read" ON public.leads FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff'])));

DROP POLICY IF EXISTS "lead_activities: crm members read" ON public.lead_activities;
CREATE POLICY "lead_activities: crm members read" ON public.lead_activities FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff'])));

DROP POLICY IF EXISTS "lead_reminders: crm members read" ON public.lead_reminders;
CREATE POLICY "lead_reminders: crm members read" ON public.lead_reminders FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff'])));

DROP POLICY IF EXISTS "payment_promises: crm members read" ON public.payment_promises;
CREATE POLICY "payment_promises: crm members read" ON public.payment_promises FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff'])));
-- Writes go through server actions (service role)
