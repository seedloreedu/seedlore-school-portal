/*
  Exceptional password access
  Password login remains disabled by default and can only be provisioned
  through the Super Admin Edge Function.
*/

begin;

alter table public.profiles
  add column if not exists password_login_enabled boolean not null default false,
  add column if not exists must_change_password boolean not null default false;

comment on column public.profiles.password_login_enabled is
  'True only when a Super Admin has explicitly provisioned password access.';
comment on column public.profiles.must_change_password is
  'Forces the portal password-change screen after temporary-password login.';

-- All existing RLS helpers resolve through current_profile_id(). Reject a
-- password-authenticated session unless Super Admin explicitly enabled it.
create or replace function private.current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.profiles p
  where p.auth_user_id = (select auth.uid())
    and p.status = 'active'
    and (
      not exists (
        select 1
        from jsonb_array_elements(
          coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)
        ) as authentication_method
        where authentication_method ->> 'method' = 'password'
      )
      or p.password_login_enabled = true
    )
  limit 1
$$;

create or replace function public.my_password_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'password_login_enabled', p.password_login_enabled,
    'must_change_password', p.must_change_password
  )
  into v_result
  from public.profiles p
  where p.auth_user_id = (select auth.uid())
    and p.status = 'active';

  if v_result is null then
    raise exception 'Active portal profile required';
  end if;

  return v_result;
end;
$$;

create or replace function public.complete_password_setup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set must_change_password = false
  where auth_user_id = (select auth.uid())
    and status = 'active'
    and password_login_enabled = true;

  if not found then
    raise exception 'Password access is not enabled for this account';
  end if;
end;
$$;

revoke all on function public.my_password_access_status() from public, anon;
grant execute on function public.my_password_access_status() to authenticated;
revoke all on function public.complete_password_setup() from public, anon;
grant execute on function public.complete_password_setup() to authenticated;

commit;
