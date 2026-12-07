-- L.A Motors workshop job costing
-- Internal staff-only parts/labour costing. No customer access.

create table if not exists public.job_cost_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.job_cards(id) on delete cascade,
  kind text not null check (kind in ('part','labour','other')),
  description text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_cost numeric(10,2) not null default 0 check (unit_cost >= 0),
  unit_price numeric(10,2) not null default 0 check (unit_price >= 0),
  created_at timestamptz not null default now()
);

create index if not exists job_cost_items_job_id_idx
on public.job_cost_items(job_id);

alter table public.job_cost_items enable row level security;

drop policy if exists "staff manage job cost items"
on public.job_cost_items;

create policy "staff manage job cost items"
on public.job_cost_items
for all
to authenticated
using ((select public.is_staff()))
with check ((select public.is_staff()));

revoke all on table public.job_cost_items from anon;
grant select, insert, update, delete on table public.job_cost_items to authenticated;
