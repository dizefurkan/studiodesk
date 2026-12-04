-- WhatsApp group reader: a read-only Baileys companion (services/wa-reader) linked to a staff
-- member's own WhatsApp account forwards group metadata, polls and poll votes to StudioDesk.
-- All access goes through server code with the service-role client (scoped to organization_id),
-- so RLS is enabled without policies.

-- Students: gender, used to balance partners in couple dances
alter table public.students
  add column if not exists gender text check (gender in ('female', 'male'));

-- One reader connection per organization. The reader authenticates with a token whose
-- SHA-256 hash is stored here; the token itself is shown once.
create table public.whatsapp_connectors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  token_hash text not null unique,
  status text not null default 'waiting'
    check (status in ('waiting', 'qr', 'connected', 'disconnected', 'logged_out')),
  qr text,
  account_phone text,
  account_name text,
  last_seen_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.whatsapp_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  jid text not null,
  subject text,
  participant_count integer not null default 0,
  course_id uuid references public.courses(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, jid)
);
create index whatsapp_groups_course_idx on public.whatsapp_groups(course_id);

-- A WhatsApp user seen in the organization's groups. WhatsApp may only give a LID
-- (hidden id) for some participants; phone is filled in when it is known.
create table public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lid text,
  phone text,
  name text,
  student_id uuid references public.students(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, lid),
  unique (organization_id, phone),
  check (lid is not null or phone is not null)
);
create index whatsapp_contacts_student_idx on public.whatsapp_contacts(student_id);

create table public.whatsapp_group_members (
  group_id uuid not null references public.whatsapp_groups(id) on delete cascade,
  contact_id uuid not null references public.whatsapp_contacts(id) on delete cascade,
  is_admin boolean not null default false,
  primary key (group_id, contact_id)
);
create index whatsapp_group_members_contact_idx on public.whatsapp_group_members(contact_id);

create table public.whatsapp_polls (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  group_id uuid not null references public.whatsapp_groups(id) on delete cascade,
  message_id text not null,
  question text not null,
  options jsonb not null default '[]'::jsonb,
  -- option name → 'yes' | 'no' | 'ignore' (guessed from the text, editable)
  option_roles jsonb not null default '{}'::jsonb,
  creator_contact_id uuid references public.whatsapp_contacts(id) on delete set null,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (group_id, message_id)
);
create index whatsapp_polls_org_sent_idx on public.whatsapp_polls(organization_id, sent_at desc);
create index whatsapp_polls_creator_idx on public.whatsapp_polls(creator_contact_id);

create table public.whatsapp_poll_votes (
  poll_id uuid not null references public.whatsapp_polls(id) on delete cascade,
  contact_id uuid not null references public.whatsapp_contacts(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  selected jsonb not null default '[]'::jsonb,
  voted_at timestamptz not null default now(),
  primary key (poll_id, contact_id)
);
create index whatsapp_poll_votes_contact_idx on public.whatsapp_poll_votes(contact_id);
create index whatsapp_poll_votes_org_idx on public.whatsapp_poll_votes(organization_id);
create index whatsapp_connectors_created_by_idx on public.whatsapp_connectors(created_by);

alter table public.whatsapp_connectors enable row level security;
alter table public.whatsapp_groups enable row level security;
alter table public.whatsapp_contacts enable row level security;
alter table public.whatsapp_group_members enable row level security;
alter table public.whatsapp_polls enable row level security;
alter table public.whatsapp_poll_votes enable row level security;

create trigger update_whatsapp_connectors_updated_at before update on public.whatsapp_connectors
  for each row execute function update_updated_at_column();
create trigger update_whatsapp_groups_updated_at before update on public.whatsapp_groups
  for each row execute function update_updated_at_column();
create trigger update_whatsapp_contacts_updated_at before update on public.whatsapp_contacts
  for each row execute function update_updated_at_column();
