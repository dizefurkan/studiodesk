-- Sticky notes and reminders. A note can be about a student or about the studio in general,
-- is visible to the whole team unless marked private, and is never removed for good
-- (done and deleted are timestamps). Idempotent.

CREATE TABLE IF NOT EXISTS public.notes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  student_id      UUID REFERENCES public.students(id) ON DELETE CASCADE,
  body            VARCHAR(1000) NOT NULL CHECK (length(btrim(body)) > 0),
  color           TEXT NOT NULL DEFAULT 'yellow' CHECK (color IN ('yellow', 'green', 'blue', 'pink')),
  visibility      TEXT NOT NULL DEFAULT 'team' CHECK (visibility IN ('team', 'private')),
  pinned          BOOLEAN NOT NULL DEFAULT false,
  due_at          TIMESTAMPTZ,
  done_at         TIMESTAMPTZ,
  done_by         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at      TIMESTAMPTZ,
  deleted_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notes_org_open   ON public.notes(organization_id, due_at) WHERE done_at IS NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_notes_org_id     ON public.notes(organization_id);
CREATE INDEX IF NOT EXISTS idx_notes_student_id ON public.notes(student_id);
CREATE INDEX IF NOT EXISTS idx_notes_done_by    ON public.notes(done_by);
CREATE INDEX IF NOT EXISTS idx_notes_deleted_by ON public.notes(deleted_by);
CREATE INDEX IF NOT EXISTS idx_notes_created_by ON public.notes(created_by);

DROP TRIGGER IF EXISTS update_notes_updated_at ON public.notes;
CREATE TRIGGER update_notes_updated_at BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notes: members read team and own" ON public.notes;
CREATE POLICY "notes: members read team and own" ON public.notes FOR SELECT TO authenticated
  USING (
    organization_id IN (SELECT public.user_org_ids())
    AND (visibility = 'team' OR created_by = (SELECT auth.uid()))
  );
-- Writes go through server actions (service role)
