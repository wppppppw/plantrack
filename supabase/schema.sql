-- PlanTrack Cloud Sync Schema for Supabase (PostgreSQL)
-- Strict Row Level Security (RLS) + Realtime sync for multi-device progress tracking

create table if not exists public.plan_categories (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  color text not null default '#4f46e5',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint plan_categories_name_nonempty check (char_length(trim(name)) > 0)
);

create table if not exists public.plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  code text not null,
  title text not null,
  description text not null default '',
  category_id text not null,
  priority text not null default 'medium',
  status text not null default 'not_started',
  start_date text not null default '',
  end_date text not null default '',
  progress_mode text not null default 'subtasks',
  subtasks jsonb not null default '[]'::jsonb,
  metric jsonb not null default '{"current":0,"target":10,"unit":"次","step":1}'::jsonb,
  manual_progress smallint not null default 0,
  logs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint plans_title_nonempty check (char_length(trim(title)) > 0),
  constraint plans_priority_valid check (priority in ('high', 'medium', 'low')),
  constraint plans_status_valid check (status in ('not_started', 'in_progress', 'completed', 'paused')),
  constraint plans_mode_valid check (progress_mode in ('subtasks', 'metric', 'manual')),
  constraint plans_manual_progress_range check (manual_progress between 0 and 100)
);

-- Indexes supporting RLS predicates and ordered queries
create index if not exists plan_categories_user_sort_idx
  on public.plan_categories (user_id, sort_order);

create index if not exists plans_user_updated_idx
  on public.plans (user_id, updated_at desc);

-- Minimal explicit privileges: deny anon/public, grant authenticated only
revoke all on public.plan_categories, public.plans from public, anon;
grant select, insert, update, delete on public.plan_categories, public.plans to authenticated;

-- Enable and force Row Level Security
alter table public.plan_categories enable row level security;
alter table public.plan_categories force row level security;

alter table public.plans enable row level security;
alter table public.plans force row level security;

-- RLS policies for plan_categories (cached auth.uid() via subselect)
drop policy if exists plan_categories_select_own on public.plan_categories;
create policy plan_categories_select_own on public.plan_categories
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists plan_categories_insert_own on public.plan_categories;
create policy plan_categories_insert_own on public.plan_categories
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists plan_categories_update_own on public.plan_categories;
create policy plan_categories_update_own on public.plan_categories
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists plan_categories_delete_own on public.plan_categories;
create policy plan_categories_delete_own on public.plan_categories
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- RLS policies for plans (cached auth.uid() via subselect)
drop policy if exists plans_select_own on public.plans;
create policy plans_select_own on public.plans
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists plans_insert_own on public.plans;
create policy plans_insert_own on public.plans
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists plans_update_own on public.plans;
create policy plans_update_own on public.plans
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists plans_delete_own on public.plans;
create policy plans_delete_own on public.plans
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Enable Realtime Postgres Changes for live phone <-> PC sync
alter table public.plan_categories replica identity full;
alter table public.plans replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'plan_categories'
  ) then
    alter publication supabase_realtime add table public.plan_categories;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'plans'
  ) then
    alter publication supabase_realtime add table public.plans;
  end if;
end $$;
