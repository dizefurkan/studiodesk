-- Fill-ins for a WhatsApp attendance poll: when a couple class is short of women or men, the
-- studio picks students to invite for that lesson and tracks where each stands:
--   invited   - asked to come
--   coming    - said yes (counts toward filling the gap)
--   declined  - can't come
-- Like the other WhatsApp tables: RLS on, no policies; read and written only through server
-- actions with the service role, always scoped to the organization. Idempotent.

CREATE TABLE IF NOT EXISTS public.whatsapp_poll_invitations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  poll_id         UUID NOT NULL REFERENCES public.whatsapp_polls(id) ON DELETE CASCADE,
  student_id      UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'coming', 'declined')),
  created_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (poll_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_poll_invitations_org        ON public.whatsapp_poll_invitations(organization_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_poll_invitations_student_id ON public.whatsapp_poll_invitations(student_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_poll_invitations_created_by ON public.whatsapp_poll_invitations(created_by);

DROP TRIGGER IF EXISTS update_whatsapp_poll_invitations_updated_at ON public.whatsapp_poll_invitations;
CREATE TRIGGER update_whatsapp_poll_invitations_updated_at BEFORE UPDATE ON public.whatsapp_poll_invitations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.whatsapp_poll_invitations ENABLE ROW LEVEL SECURITY;
