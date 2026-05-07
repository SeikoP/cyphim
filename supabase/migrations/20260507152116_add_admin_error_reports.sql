create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

create table if not exists public.admin_error_reports (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('android', 'desktop', 'web', 'unknown')),
  area text not null,
  severity text not null check (severity in ('critical', 'warning', 'info')),
  status text not null default 'new' check (status in ('new', 'triaging', 'planned', 'fixed', 'ignored')),
  title text not null,
  summary text not null,
  fingerprint text not null,
  context jsonb not null default '{}'::jsonb,
  fix_plan text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid default auth.uid() references auth.users(id) on delete set null,
  action text not null,
  target_table text not null,
  target_id uuid,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_error_reports_status_updated
  on public.admin_error_reports (status, updated_at desc);

create index if not exists idx_admin_error_reports_platform_severity
  on public.admin_error_reports (platform, severity, updated_at desc);

create index if not exists idx_admin_error_reports_fingerprint
  on public.admin_error_reports (fingerprint);

create index if not exists idx_admin_audit_logs_target
  on public.admin_audit_logs (target_table, target_id, created_at desc);

create index if not exists idx_admin_audit_logs_actor
  on public.admin_audit_logs (actor_id, created_at desc);

drop trigger if exists admin_error_reports_set_updated_at on public.admin_error_reports;
create trigger admin_error_reports_set_updated_at
before update on public.admin_error_reports
for each row execute function public.set_updated_at();

alter table public.admin_error_reports enable row level security;
alter table public.admin_audit_logs enable row level security;

drop policy if exists admin_error_reports_select_admin on public.admin_error_reports;
create policy admin_error_reports_select_admin on public.admin_error_reports
for select to authenticated using ((select public.is_admin()) is true);

drop policy if exists admin_error_reports_insert_admin on public.admin_error_reports;
create policy admin_error_reports_insert_admin on public.admin_error_reports
for insert to authenticated with check ((select public.is_admin()) is true and created_by = auth.uid());

drop policy if exists admin_error_reports_update_admin on public.admin_error_reports;
create policy admin_error_reports_update_admin on public.admin_error_reports
for update to authenticated
using ((select public.is_admin()) is true)
with check ((select public.is_admin()) is true);

drop policy if exists admin_audit_logs_select_admin on public.admin_audit_logs;
create policy admin_audit_logs_select_admin on public.admin_audit_logs
for select to authenticated using ((select public.is_admin()) is true);

drop policy if exists admin_audit_logs_insert_admin on public.admin_audit_logs;
create policy admin_audit_logs_insert_admin on public.admin_audit_logs
for insert to authenticated with check ((select public.is_admin()) is true and actor_id = auth.uid());
