-- Only groups linked to a course keep members, polls and votes; the others keep just their name
-- (the reader's account is a personal one and is in unrelated groups too).
-- The reader is asked to resync right after a group gets linked.
alter table public.whatsapp_connectors
  add column if not exists resync_requested boolean not null default false;

delete from public.whatsapp_group_members m
using public.whatsapp_groups g
where g.id = m.group_id and g.course_id is null;

delete from public.whatsapp_polls p
using public.whatsapp_groups g
where g.id = p.group_id and g.course_id is null;

delete from public.whatsapp_contacts c
where c.student_id is null
  and not exists (select 1 from public.whatsapp_group_members m where m.contact_id = c.id)
  and not exists (select 1 from public.whatsapp_poll_votes v where v.contact_id = c.id);
