-- Build 316 review candidate: technician roster, dated capacity and job allocation.
-- Apply only after the commercial foundation is active and verified, on a disposable DB first.
-- No legacy data is modified. No customer-facing job card columns are added.
begin;

create table if not exists public.workshop_technicians (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id),
  name text not null check (length(trim(name)) between 1 and 80),
  active boolean not null default true,
  unique (id,garage_id)
);
create unique index if not exists workshop_technicians_name_uidx
on public.workshop_technicians(garage_id,lower(trim(name)));

create table if not exists public.workshop_technician_capacity (
  garage_id uuid not null references public.garages(id),
  technician_id uuid not null,
  work_date date not null,
  available_minutes integer not null check (available_minutes between 0 and 1440),
  primary key (garage_id,technician_id,work_date),
  foreign key (technician_id,garage_id) references public.workshop_technicians(id,garage_id)
);
create index if not exists workshop_capacity_day_idx
on public.workshop_technician_capacity(garage_id,work_date);

create table if not exists public.workshop_job_allocations (
  garage_id uuid not null references public.garages(id),
  job_id uuid not null,
  technician_id uuid,
  estimated_minutes integer check (estimated_minutes between 1 and 10080),
  actual_minutes integer check (actual_minutes between 0 and 10080),
  bay_label text check (length(trim(bay_label)) between 1 and 40),
  primary key (garage_id,job_id),
  foreign key (job_id,garage_id) references public.job_cards(id,garage_id) on delete cascade,
  foreign key (technician_id,garage_id) references public.workshop_technicians(id,garage_id)
);
create index if not exists workshop_allocations_technician_idx
on public.workshop_job_allocations(garage_id,technician_id);

alter table public.workshop_technicians enable row level security;
alter table public.workshop_technician_capacity enable row level security;
alter table public.workshop_job_allocations enable row level security;

-- Planner data is internal, including for customers who can view their own job cards.
revoke all on public.workshop_technicians,public.workshop_technician_capacity,public.workshop_job_allocations from public,anon,authenticated;
grant select,insert,update on public.workshop_technicians,public.workshop_technician_capacity,public.workshop_job_allocations to authenticated;

drop policy if exists "workshop read technicians" on public.workshop_technicians;
create policy "workshop read technicians" on public.workshop_technicians for select to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
drop policy if exists "managers add technicians" on public.workshop_technicians;
create policy "managers add technicians" on public.workshop_technicians for insert to authenticated
with check (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));
drop policy if exists "managers edit technicians" on public.workshop_technicians;
create policy "managers edit technicians" on public.workshop_technicians for update to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id))
with check (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));

drop policy if exists "workshop read capacity" on public.workshop_technician_capacity;
create policy "workshop read capacity" on public.workshop_technician_capacity for select to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
drop policy if exists "planners add capacity" on public.workshop_technician_capacity;
create policy "planners add capacity" on public.workshop_technician_capacity for insert to authenticated
with check (garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor'));
drop policy if exists "planners edit capacity" on public.workshop_technician_capacity;
create policy "planners edit capacity" on public.workshop_technician_capacity for update to authenticated
using (garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor'))
with check (garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor'));

drop policy if exists "workshop read allocations" on public.workshop_job_allocations;
create policy "workshop read allocations" on public.workshop_job_allocations for select to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
drop policy if exists "planners add allocations" on public.workshop_job_allocations;
create policy "planners add allocations" on public.workshop_job_allocations for insert to authenticated
with check (garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor'));
drop policy if exists "planners edit allocations" on public.workshop_job_allocations;
create policy "planners edit allocations" on public.workshop_job_allocations for update to authenticated
using (garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor'))
with check (garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor'));

commit;
