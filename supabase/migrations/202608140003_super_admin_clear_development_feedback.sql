begin;

drop policy if exists development_delete on public.student_development_notes;
create policy development_delete
on public.student_development_notes
for delete
to authenticated
using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

commit;
