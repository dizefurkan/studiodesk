-- CRM groups: free labels the studio names itself ("Weekend waiting list", "Waiting for 21:00"),
-- for leads who haven't settled on a class yet. A lead can be in several groups.
-- Reads: owners, managers and staff; writes through server actions. Idempotent.

CREATE TABLE IF NOT EXISTS public.lead_groups (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name            TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  created_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_groups_org_name ON public.lead_groups(organization_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_lead_groups_created_by ON public.lead_groups(created_by);

DROP TRIGGER IF EXISTS update_lead_groups_updated_at ON public.lead_groups;
CREATE TRIGGER update_lead_groups_updated_at BEFORE UPDATE ON public.lead_groups
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.lead_group_members (
  lead_id    UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  group_id   UUID NOT NULL REFERENCES public.lead_groups(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (lead_id, group_id)
);
CREATE INDEX IF NOT EXISTS idx_lead_group_members_group_id ON public.lead_group_members(group_id);

ALTER TABLE public.lead_groups        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_group_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lead_groups: crm members read" ON public.lead_groups;
CREATE POLICY "lead_groups: crm members read" ON public.lead_groups FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff'])));

DROP POLICY IF EXISTS "lead_group_members: crm members read" ON public.lead_group_members;
CREATE POLICY "lead_group_members: crm members read" ON public.lead_group_members FOR SELECT TO authenticated
  USING (group_id IN (
    SELECT id FROM public.lead_groups
    WHERE organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager','staff']))
  ));
-- Writes go through server actions (service role)
