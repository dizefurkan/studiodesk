-- Instructor gender (optional). Idempotent.
ALTER TABLE public.instructors
  ADD COLUMN IF NOT EXISTS gender TEXT CHECK (gender IS NULL OR gender IN ('female', 'male'));
COMMENT ON COLUMN public.instructors.gender IS 'Instructor gender: female | male (optional)';
