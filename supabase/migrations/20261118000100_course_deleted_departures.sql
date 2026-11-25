-- When a course is deleted its students leave it: their enrolment moves to the departures
-- list (reason 'course_deleted') so the student's "Past courses" still shows it, and no
-- course_students row points at a deleted course any more. Idempotent.
ALTER TABLE public.course_student_departures
  DROP CONSTRAINT IF EXISTS course_student_departures_reason_check;
ALTER TABLE public.course_student_departures
  ADD CONSTRAINT course_student_departures_reason_check
  CHECK (reason IN ('removed', 'moved', 'course_deleted'));

-- Courses deleted before this change: move their enrolments the same way
INSERT INTO public.course_student_departures (course_id, student_id, joined_at, left_at, reason, left_by)
SELECT cs.course_id, cs.student_id, cs.joined_at, COALESCE(c.deleted_at, now()), 'course_deleted', c.deleted_by
FROM public.course_students cs
JOIN public.courses c ON c.id = cs.course_id
WHERE c.deleted_at IS NOT NULL;

DELETE FROM public.course_students cs
USING public.courses c
WHERE c.id = cs.course_id AND c.deleted_at IS NOT NULL;
