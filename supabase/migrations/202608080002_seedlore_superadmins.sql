/*
  Assign the approved Seedlore Super Admin accounts.

  Before running, create or invite all four addresses under:
  Supabase Dashboard -> Authentication -> Users
*/

begin;

do $$
declare
  v_missing text;
  v_actor uuid;
  v_account record;
  v_profile_id uuid;
begin
  select string_agg(required.email, ', ' order by required.email)
  into v_missing
  from (
    values
      ('indranil44u@gmail.com'),
      ('priyanka.sc@seedloreedu.com'),
      ('sanjukta.d@seedloreedu.com'),
      ('sayantani.b@seedloreedu.com')
  ) as required(email)
  left join auth.users auth_user on lower(auth_user.email) = required.email
  where auth_user.id is null;

  if v_missing is not null then
    raise exception 'Create or invite these Supabase Authentication users first: %', v_missing;
  end if;

  for v_account in
    select auth_user.id as auth_user_id, required.email, required.full_name
    from (
      values
        ('indranil44u@gmail.com', 'Indranil'),
        ('priyanka.sc@seedloreedu.com', 'Priyanka Chaudhuri'),
        ('sanjukta.d@seedloreedu.com', 'Sanjukta Datta'),
        ('sayantani.b@seedloreedu.com', 'Sayantani Bhattacharya')
    ) as required(email, full_name)
    join auth.users auth_user on lower(auth_user.email) = required.email
  loop
    select id into v_profile_id
    from public.profiles
    where lower(email) = v_account.email
    limit 1;

    if v_profile_id is null then
      insert into public.profiles(auth_user_id, email, full_name, status, invited_role)
      values (v_account.auth_user_id, v_account.email, v_account.full_name, 'active', null)
      returning id into v_profile_id;
    else
      update public.profiles
      set auth_user_id = v_account.auth_user_id,
          full_name = case when trim(coalesce(full_name, '')) = '' then v_account.full_name else full_name end,
          status = 'active',
          invited_role = null,
          deactivated_at = null
      where id = v_profile_id;
    end if;
  end loop;

  select pr.profile_id into v_actor
  from public.platform_roles pr
  where pr.role = 'seedlore_super_admin'
  limit 1;

  if v_actor is null then
    select id into v_actor
    from public.profiles
    where lower(email) = 'indranil44u@gmail.com';
  end if;

  insert into public.platform_roles(profile_id, role, assigned_by)
  select p.id, 'seedlore_super_admin', v_actor
  from public.profiles p
  where lower(p.email) in (
    'indranil44u@gmail.com',
    'priyanka.sc@seedloreedu.com',
    'sanjukta.d@seedloreedu.com',
    'sayantani.b@seedloreedu.com'
  )
  on conflict (profile_id, role) do nothing;
end;
$$;

commit;
