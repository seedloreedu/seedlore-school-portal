do $$
begin
  if to_regprocedure('public.assign_course_to_school(uuid,uuid,boolean)') is null then
    raise exception 'Verification failed: assign_course_to_school is missing';
  end if;
  if to_regprocedure('public.remove_course_from_school(uuid,uuid)') is null then
    raise exception 'Verification failed: remove_course_from_school is missing';
  end if;
end
$$;

select 'shared course assignment actions ready' as result;
