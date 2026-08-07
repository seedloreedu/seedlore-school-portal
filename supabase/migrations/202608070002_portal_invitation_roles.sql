begin;

alter table public.profiles
  add column if not exists invited_role public.app_role;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_invited_role_supported'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_invited_role_supported
      check (invited_role is null or invited_role in ('school_teacher', 'seedlore_trainer'));
  end if;
end
$$;

comment on column public.profiles.invited_role is
  'Invitation workflow hint only. Authorization is always derived from platform roles, school memberships and assignments.';

create index if not exists idx_profiles_invited_role
  on public.profiles(invited_role)
  where invited_role is not null;

commit;
