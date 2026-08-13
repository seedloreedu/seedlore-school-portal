/*
  Seedlore Schools Portal - features 1 to 7
  Run after SEEDLORE_SUPABASE_SETUP.sql and SEEDLORE_INCREMENTAL_UPDATE_20260714.sql.

  Adds trainer administration/school scope, certificates, student development notes,
  action-centre RPC, supporting RLS, validation, auditing and demo trainer records.
*/

begin;

do $$ begin
  create type public.trainer_status as enum ('invited','active','on_leave','inactive','archived');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.certificate_status as enum ('not_eligible','eligible','recommended','issued','received','withheld');
exception when duplicate_object then null; end $$;

create table if not exists public.trainers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete restrict,
  trainer_code text not null unique check (trainer_code ~ '^[A-Z0-9_-]{2,24}$'),
  expertise text[] not null default '{}',
  qualifications text,
  availability_notes text,
  joining_date date,
  status public.trainer_status not null default 'invited',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.trainer_school_assignments (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  status public.account_status not null default 'active',
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trainer_school_unique unique (trainer_id,school_id),
  constraint trainer_school_end_consistent check (status='active' or ended_at is not null)
);

create table if not exists public.student_certificates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  enrollment_id uuid not null unique references public.batch_enrollments(id) on delete restrict,
  status public.certificate_status not null default 'not_eligible',
  eligibility_date date,
  completion_date date,
  attendance_percent numeric(5,2) check (attendance_percent between 0 and 100),
  certificate_number text unique,
  issued_at timestamptz,
  issued_by uuid references public.profiles(id) on delete set null,
  delivery_method text,
  received_at timestamptz,
  received_confirmed_by uuid references public.profiles(id) on delete set null,
  notes text,
  file_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint certificate_issue_consistent check (
    status not in ('issued','received') or (certificate_number is not null and issued_at is not null and issued_by is not null)
  ),
  constraint certificate_received_consistent check (status <> 'received' or received_at is not null)
);

create table if not exists public.student_development_notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  enrollment_id uuid not null references public.batch_enrollments(id) on delete restrict,
  session_id uuid references public.sessions(id) on delete set null,
  author_trainer_profile_id uuid not null references public.profiles(id) on delete restrict,
  strengths text,
  development_areas text,
  recommendation text,
  observation_date date not null default current_date,
  visibility public.note_visibility not null default 'school_staff',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint development_note_has_content check (
    nullif(trim(strengths),'') is not null or nullif(trim(development_areas),'') is not null or nullif(trim(recommendation),'') is not null
  )
);

create index if not exists idx_trainer_school_active on public.trainer_school_assignments(school_id,trainer_id,status);
create index if not exists idx_certificates_school_status on public.student_certificates(school_id,status);
create index if not exists idx_development_enrollment_time on public.student_development_notes(enrollment_id,observation_date desc);

commit;

begin;

create or replace function private.validate_trainer()
returns trigger language plpgsql set search_path='' as $$
begin
  if not exists (select 1 from public.platform_roles where profile_id=new.profile_id and role='seedlore_trainer') then
    raise exception 'Trainer record requires the Seedlore Trainer platform role';
  end if;
  return new;
end;
$$;

create or replace function private.validate_trainer_school_assignment()
returns trigger language plpgsql set search_path='' as $$
begin
  if not exists (select 1 from public.schools where id=new.school_id and is_active) then
    raise exception 'Trainer assignment requires an active school';
  end if;
  if not exists (select 1 from public.trainers where id=new.trainer_id and status in ('active','invited','on_leave')) then
    raise exception 'Trainer assignment requires a current trainer';
  end if;
  if new.status='active' then new.ended_at:=null;
  elsif new.ended_at is null then new.ended_at:=now(); end if;
  return new;
end;
$$;

create or replace function private.can_access_school_dashboard(p_school_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
    or private.has_school_role(p_school_id,array['school_management','school_teacher','committee_viewer']::public.app_role[])
    or exists(select 1 from public.batch_trainers bt where bt.school_id=p_school_id
      and bt.trainer_profile_id=private.current_profile_id())
    or exists(select 1 from public.trainer_school_assignments tsa
      join public.trainers t on t.id=tsa.trainer_id
      where tsa.school_id=p_school_id and tsa.status='active' and tsa.ended_at is null
        and t.profile_id=private.current_profile_id() and t.status in ('active','invited','on_leave'))
$$;

-- A batch trainer must first be available to the batch school.
create or replace function private.validate_batch_trainer()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_trainer uuid;
begin
  select school_id into v_school from public.batches where id = new.batch_id;
  select id into v_trainer from public.trainers where profile_id = new.trainer_profile_id
    and status in ('active','invited','on_leave');
  if new.school_id <> v_school then raise exception 'Trainer assignment school must match batch school'; end if;
  if v_trainer is null or not exists (
    select 1 from public.trainer_school_assignments tsa
    where tsa.trainer_id=v_trainer and tsa.school_id=v_school
      and tsa.status='active' and tsa.ended_at is null
  ) then
    raise exception 'Trainer must first be actively assigned to the batch school';
  end if;
  return new;
end;
$$;

create or replace function private.validate_certificate()
returns trigger language plpgsql set search_path='' as $$
declare v_school uuid; v_batch uuid; v_actor uuid;
begin
  select school_id,batch_id into v_school,v_batch from public.batch_enrollments where id=new.enrollment_id;
  if v_school is null or new.school_id<>v_school then raise exception 'Certificate must match enrollment school'; end if;
  v_actor:=private.current_profile_id();
  if v_actor is not null
    and not private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
    and private.is_assigned_trainer_for_batch(v_batch) then
    if new.status not in ('not_eligible','eligible','recommended','withheld')
      or new.certificate_number is not null or new.issued_at is not null or new.received_at is not null then
      raise exception 'Trainers may recommend certificates but only Admin may issue or confirm receipt';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.validate_development_note()
returns trigger language plpgsql set search_path='' as $$
declare v_school uuid; v_batch uuid;
begin
  select school_id,batch_id into v_school,v_batch from public.batch_enrollments where id=new.enrollment_id;
  if v_school is null or new.school_id<>v_school or new.batch_id<>v_batch then
    raise exception 'Development note must match enrollment school and batch';
  end if;
  if new.session_id is not null and not exists(select 1 from public.sessions where id=new.session_id and batch_id=new.batch_id) then
    raise exception 'Development note session must belong to its batch';
  end if;
  if not private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
    and not exists(select 1 from public.batch_trainers where batch_id=new.batch_id and trainer_profile_id=new.author_trainer_profile_id) then
    raise exception 'Development note author must be assigned to the batch';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_trainer on public.trainers;
create trigger validate_trainer before insert or update on public.trainers for each row execute function private.validate_trainer();
drop trigger if exists validate_trainer_school_assignment on public.trainer_school_assignments;
create trigger validate_trainer_school_assignment before insert or update on public.trainer_school_assignments for each row execute function private.validate_trainer_school_assignment();
drop trigger if exists validate_batch_trainer on public.batch_trainers;
create trigger validate_batch_trainer before insert or update on public.batch_trainers for each row execute function private.validate_batch_trainer();
drop trigger if exists validate_certificate on public.student_certificates;
create trigger validate_certificate before insert or update on public.student_certificates for each row execute function private.validate_certificate();
drop trigger if exists validate_development_note on public.student_development_notes;
create trigger validate_development_note before insert or update on public.student_development_notes for each row execute function private.validate_development_note();

do $$ declare t text; begin
  foreach t in array array['trainers','trainer_school_assignments','student_certificates','student_development_notes'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I',t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()',t);
    execute format('drop trigger if exists capture_audit_event on public.%I',t);
    execute format('create trigger capture_audit_event after insert or update or delete on public.%I for each row execute function private.capture_audit_event()',t);
  end loop;
end $$;

commit;

begin;

do $$ declare t text; begin
  foreach t in array array['trainers','trainer_school_assignments','student_certificates','student_development_notes'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on public.%I from anon',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  end loop;
end $$;

drop policy if exists trainers_select on public.trainers;
create policy trainers_select on public.trainers for select to authenticated using (
  profile_id=private.current_profile_id()
  or private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
);
drop policy if exists trainers_manage on public.trainers;
create policy trainers_manage on public.trainers for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin']::public.app_role[]));

drop policy if exists trainer_schools_select on public.trainer_school_assignments;
create policy trainer_schools_select on public.trainer_school_assignments for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.trainers t where t.id=trainer_id and t.profile_id=private.current_profile_id())
);
drop policy if exists trainer_schools_manage on public.trainer_school_assignments;
create policy trainer_schools_manage on public.trainer_school_assignments for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

drop policy if exists certificates_select on public.student_certificates;
create policy certificates_select on public.student_certificates for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.has_school_role(school_id,array['school_management']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.id=enrollment_id
    and (private.is_assigned_teacher_for_batch(be.batch_id) or private.is_assigned_trainer_for_batch(be.batch_id)))
);
drop policy if exists certificates_insert on public.student_certificates;
create policy certificates_insert on public.student_certificates for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.id=enrollment_id and private.is_assigned_trainer_for_batch(be.batch_id))
);
drop policy if exists certificates_update on public.student_certificates;
create policy certificates_update on public.student_certificates for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.id=enrollment_id and private.is_assigned_trainer_for_batch(be.batch_id))
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.id=enrollment_id and private.is_assigned_trainer_for_batch(be.batch_id))
);

drop policy if exists development_select on public.student_development_notes;
create policy development_select on public.student_development_notes for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_trainer_for_batch(batch_id)
  or (visibility in ('school_staff','dashboard') and (
    private.is_assigned_teacher_for_batch(batch_id)
    or private.has_school_role(school_id,array['school_management']::public.app_role[])
  ))
);
drop policy if exists development_insert on public.student_development_notes;
create policy development_insert on public.student_development_notes for insert to authenticated with check (
  author_trainer_profile_id=private.current_profile_id()
  and (
    private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
    or private.is_assigned_trainer_for_batch(batch_id)
  )
);
drop policy if exists development_update on public.student_development_notes;
create policy development_update on public.student_development_notes for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (author_trainer_profile_id=private.current_profile_id() and private.is_assigned_trainer_for_batch(batch_id))
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (author_trainer_profile_id=private.current_profile_id() and private.is_assigned_trainer_for_batch(batch_id))
);
drop policy if exists development_delete on public.student_development_notes;
create policy development_delete on public.student_development_notes for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

commit;

begin;

create or replace function public.delete_or_archive_trainer(p_trainer_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare v_actor uuid; v_profile uuid; v_has_history boolean;
begin
  v_actor:=private.current_profile_id();
  if v_actor is null or not private.has_platform_role(array['seedlore_super_admin']::public.app_role[]) then
    raise exception 'Only Seedlore Super Admin may delete trainers';
  end if;
  select profile_id into v_profile from public.trainers where id=p_trainer_id for update;
  if v_profile is null then raise exception 'Trainer not found'; end if;
  v_has_history:=exists(select 1 from public.batch_trainers where trainer_profile_id=v_profile)
    or exists(select 1 from public.session_trainers where trainer_profile_id=v_profile)
    or exists(select 1 from public.attendance_records where recorded_by=v_profile)
    or exists(select 1 from public.student_development_notes where author_trainer_profile_id=v_profile);
  if v_has_history then
    update public.trainers set status='archived',archived_at=now() where id=p_trainer_id;
    update public.trainer_school_assignments set status='inactive',ended_at=coalesce(ended_at,now()) where trainer_id=p_trainer_id and status='active';
    update public.profiles set status='inactive',deactivated_at=now() where id=v_profile;
    return 'archived';
  end if;
  delete from public.trainer_school_assignments where trainer_id=p_trainer_id;
  delete from public.trainers where id=p_trainer_id;
  delete from public.platform_roles where profile_id=v_profile and role='seedlore_trainer';
  update public.profiles set status='inactive',deactivated_at=now() where id=v_profile;
  return 'deleted';
end;
$$;
revoke all on function public.delete_or_archive_trainer(uuid) from public,anon;
grant execute on function public.delete_or_archive_trainer(uuid) to authenticated;

create or replace function public.school_action_center(p_school_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if not private.can_access_school_dashboard(p_school_id) then raise exception 'Not authorized for this school'; end if;
  with items as (
    select 'alert' kind,a.id::text entity_id,a.severity::text severity,a.title,a.message,a.created_at,'alerts' route
      from public.alerts a where a.school_id=p_school_id and a.resolved_at is null and a.visible_on_dashboard
    union all
    select 'nomination',n.id::text,case when n.consent_status='pending' then 'warning' else 'info' end,
      case when n.consent_status='pending' then 'Consent pending' else 'Nomination needs review' end,
      n.student_name||' - '||b.batch_code,n.created_at,'nominations'
      from public.student_nominations n join public.batches b on b.id=n.batch_id
      where n.school_id=p_school_id and n.status in ('submitted','under_review','consent_pending') and n.archived_at is null
      and (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
        or private.is_assigned_teacher_for_batch(n.batch_id))
    union all
    select 'session',s.id::text,'warning','Session overdue',b.batch_code||' - '||s.topic,s.planned_starts_at,'delivery'
      from public.sessions s join public.batches b on b.id=s.batch_id
      where s.school_id=p_school_id and s.status='planned' and s.planned_starts_at<now()
    union all
    select 'trainer',b.id::text,'critical','Trainer not assigned',b.batch_code||' has no trainer',b.created_at,'calendar'
      from public.batches b where b.school_id=p_school_id and b.archived_at is null
      and b.status not in ('completed','cancelled') and not exists(select 1 from public.batch_trainers bt where bt.batch_id=b.id)
    union all
    select 'certificate',c.id::text,'info','Certificate awaiting issue',st.student_name||' - '||b.batch_code,c.updated_at,'certificates'
      from public.student_certificates c join public.batch_enrollments be on be.id=c.enrollment_id
      join public.students st on st.id=be.student_id join public.batches b on b.id=be.batch_id
      where c.school_id=p_school_id and c.status in ('eligible','recommended')
      and (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
        or private.has_school_role(c.school_id,array['school_management']::public.app_role[])
        or private.is_assigned_teacher_for_batch(be.batch_id)
        or private.is_assigned_trainer_for_batch(be.batch_id))
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'entity_id',entity_id,'severity',severity,
    'title',title,'message',message,'created_at',created_at,'route',route) order by
    case severity when 'critical' then 1 when 'warning' then 2 else 3 end,created_at desc),'[]'::jsonb)
  into v_result from items;
  return v_result;
end;
$$;
revoke all on function public.school_action_center(uuid) from public,anon;
grant execute on function public.school_action_center(uuid) to authenticated;

-- Limited student outcome data avoids exposing phone numbers to school management.
create or replace function public.school_student_outcomes(p_school_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if not (
    private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
    or private.has_school_role(p_school_id,array['school_management']::public.app_role[])
    or exists(select 1 from public.batches b where b.school_id=p_school_id
      and (private.is_assigned_teacher_for_batch(b.id) or private.is_assigned_trainer_for_batch(b.id)))
  ) then raise exception 'Not authorized for student outcomes'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',be.id,'school_id',be.school_id,'batch_id',be.batch_id,
    'student_name',st.student_name,'batch_code',b.batch_code,'batch_name',b.name,
    'certificate',(select to_jsonb(c) from public.student_certificates c where c.enrollment_id=be.id),
    'development_notes',coalesce((select jsonb_agg(jsonb_build_object(
      'id',n.id,'strengths',n.strengths,'development_areas',n.development_areas,
      'recommendation',n.recommendation,'observation_date',n.observation_date,
      'visibility',n.visibility,'author_name',p.full_name
    ) order by n.observation_date desc,n.created_at desc)
      from public.student_development_notes n join public.profiles p on p.id=n.author_trainer_profile_id
      where n.enrollment_id=be.id and n.archived_at is null
        and (n.visibility in ('school_staff','dashboard')
          or private.has_platform_role(array['seedlore_super_admin','seedlore_admin','seedlore_trainer']::public.app_role[]))
    ),'[]'::jsonb)
  ) order by b.batch_code,st.student_name),'[]'::jsonb) into v_result
  from public.batch_enrollments be join public.students st on st.id=be.student_id
  join public.batches b on b.id=be.batch_id
  where be.school_id=p_school_id and be.status='active'
    and (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
      or private.has_school_role(p_school_id,array['school_management']::public.app_role[])
      or private.is_assigned_teacher_for_batch(be.batch_id)
      or private.is_assigned_trainer_for_batch(be.batch_id));
  return v_result;
end;
$$;
revoke all on function public.school_student_outcomes(uuid) from public,anon;
grant execute on function public.school_student_outcomes(uuid) to authenticated;

insert into public.trainers(profile_id,trainer_code,expertise,qualifications,joining_date,status,created_by)
select p.id,case when p.email like 'trainer1%' then 'TRN-001' else 'TRN-002' end,
  array['Robotics','AI','Electronics'],'Seedlore programme trainer','2026-04-01','active',
  '10000000-0000-0000-0000-000000000001'::uuid
from public.profiles p join public.platform_roles pr on pr.profile_id=p.id and pr.role='seedlore_trainer'
where p.email in ('trainer1@seedlore.demo','trainer2@seedlore.demo')
on conflict(profile_id) do nothing;

insert into public.trainer_school_assignments(trainer_id,school_id,status,assigned_by)
select distinct t.id,bt.school_id,'active'::public.account_status,
  '10000000-0000-0000-0000-000000000002'::uuid
from public.batch_trainers bt join public.trainers t on t.profile_id=bt.trainer_profile_id
on conflict(trainer_id,school_id) do update set status='active',ended_at=null;

-- Preserve the selective permissions RLS policies require.
grant usage on schema private to authenticated;
grant execute on function private.current_profile_id() to authenticated;
grant execute on function private.has_platform_role(public.app_role[]) to authenticated;
grant execute on function private.has_school_role(uuid,public.app_role[]) to authenticated;
grant execute on function private.is_assigned_teacher_for_batch(uuid) to authenticated;
grant execute on function private.is_assigned_trainer_for_batch(uuid) to authenticated;
grant execute on function private.can_access_school_dashboard(uuid) to authenticated;

commit;
