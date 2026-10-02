create index if not exists idx_admin_error_reports_created_by
  on public.admin_error_reports (created_by);

create index if not exists idx_admin_error_reports_assigned_to
  on public.admin_error_reports (assigned_to);

drop policy if exists admin_error_reports_insert_admin on public.admin_error_reports;
create policy admin_error_reports_insert_admin on public.admin_error_reports
for insert to authenticated
with check (
  ((select public.is_admin()) is true)
  and created_by = (select auth.uid())
);

drop policy if exists admin_audit_logs_insert_admin on public.admin_audit_logs;
create policy admin_audit_logs_insert_admin on public.admin_audit_logs
for insert to authenticated
with check (
  ((select public.is_admin()) is true)
  and actor_id = (select auth.uid())
);
