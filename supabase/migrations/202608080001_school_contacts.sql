/*
  Additional school contacts
  - Keeps the existing primary contact fields on schools.
  - Stores any number of alternate contacts separately.
  - School-authorized users may read contacts; only Super Admin may edit them.
*/

begin;

create table if not exists public.school_contacts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  designation text check (designation is null or char_length(trim(designation)) <= 120),
  email text check (email is null or char_length(trim(email)) between 3 and 254),
  phone_number text check (phone_number is null or char_length(trim(phone_number)) between 7 and 20),
  receives_notifications boolean not null default false,
  is_active boolean not null default true,
  sort_order smallint not null default 0 check (sort_order between 0 and 100),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_contacts_contact_method_check
    check (email is not null or phone_number is not null)
);

create index if not exists school_contacts_school_id_idx
  on public.school_contacts(school_id, is_active, sort_order);

alter table public.school_contacts enable row level security;

drop policy if exists school_contacts_select on public.school_contacts;
create policy school_contacts_select on public.school_contacts
for select to authenticated
using (private.can_access_school_dashboard(school_id));

drop policy if exists school_contacts_manage on public.school_contacts;
create policy school_contacts_manage on public.school_contacts
for all to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
)
with check (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
);

grant select, insert, update, delete on public.school_contacts to authenticated;

drop trigger if exists audit_school_contacts on public.school_contacts;
create trigger audit_school_contacts
after insert or update or delete on public.school_contacts
for each row execute function private.capture_audit_event();

commit;
