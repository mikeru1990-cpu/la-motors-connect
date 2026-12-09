-- Garage OS 317 review candidate: private, versioned vehicle health checks.
-- Requires verified commercial foundation (including job_cards(id,garage_id)).
-- Test with two tenants in a disposable database before production activation.
begin;

create or replace function private.valid_vehicle_health_items(items jsonb, finalised boolean)
returns boolean
language plpgsql immutable security invoker set search_path=''
as $$
declare
  item_key text;
  entry jsonb;
  rating text;
  note text;
  required_keys text[] := array['tyres','brakes','steering','suspension','lights','fluids','battery','exhaust','visibility','warning_lights'];
begin
  if items is null or jsonb_typeof(items) <> 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(items)) <> cardinality(required_keys) then return false; end if;
  foreach item_key in array required_keys loop
    entry := items -> item_key;
    if entry is null or jsonb_typeof(entry) <> 'object' then return false; end if;
    if not (entry ? 'rating' and entry ? 'notes') or
       jsonb_typeof(entry->'rating') is distinct from 'string' or
       jsonb_typeof(entry->'notes') is distinct from 'string' then return false; end if;
    if (select count(*) from jsonb_object_keys(entry)) <> 2 then return false; end if;
    rating := entry->>'rating'; note := entry->>'notes';
    if rating not in ('unchecked','green','amber','red','not_applicable') or length(note)>1000 then return false; end if;
    if finalised and (rating='unchecked' or (rating in ('amber','red','not_applicable') and length(trim(note))=0)) then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function private.valid_vehicle_health_items(jsonb,boolean) from public,anon;
grant execute on function private.valid_vehicle_health_items(jsonb,boolean) to authenticated;

create table if not exists public.vehicle_health_checks (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id),
  job_id uuid not null,
  items jsonb not null,
  recommendations text not null default '' check (length(recommendations)<=4000),
  status text not null default 'draft' check (status in ('draft','completed')),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_by uuid references auth.users(id),
  completed_at timestamptz,
  foreign key (job_id,garage_id) references public.job_cards(id,garage_id),
  check (private.valid_vehicle_health_items(items,status='completed')),
  check ((status='draft' and completed_at is null and completed_by is null)
      or (status='completed' and completed_at is not null and completed_by is not null))
);
create unique index if not exists vehicle_health_one_draft_idx
on public.vehicle_health_checks(garage_id,job_id) where status='draft';
create index if not exists vehicle_health_job_history_idx
on public.vehicle_health_checks(garage_id,job_id,created_at desc);

create or replace function private.guard_vehicle_health_check()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
  if auth.uid() is null then raise exception 'Workshop login required'; end if;
  if tg_op='INSERT' then
    new.created_by := auth.uid();
    new.created_at := clock_timestamp();
  else
    if old.status='completed' then raise exception 'Completed inspections cannot be edited'; end if;
    if new.id is distinct from old.id or new.garage_id is distinct from old.garage_id
      or new.job_id is distinct from old.job_id then raise exception 'Inspection identity cannot be changed'; end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := clock_timestamp();
  if new.status='completed' then
    new.completed_at := new.updated_at; new.completed_by := auth.uid();
  else
    new.completed_at := null; new.completed_by := null;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_vehicle_health_check() from public,anon;
grant execute on function private.guard_vehicle_health_check() to authenticated;
drop trigger if exists vehicle_health_guard on public.vehicle_health_checks;
create trigger vehicle_health_guard before insert or update on public.vehicle_health_checks
for each row execute function private.guard_vehicle_health_check();

alter table public.vehicle_health_checks enable row level security;
revoke all on public.vehicle_health_checks from public,anon,authenticated;
grant select,insert,update on public.vehicle_health_checks to authenticated;

drop policy if exists "workshop read health checks" on public.vehicle_health_checks;
create policy "workshop read health checks" on public.vehicle_health_checks for select to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
drop policy if exists "workshop insert health checks" on public.vehicle_health_checks;
create policy "workshop insert health checks" on public.vehicle_health_checks for insert to authenticated
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop') and created_by=auth.uid());
drop policy if exists "workshop update draft health checks" on public.vehicle_health_checks;
create policy "workshop update draft health checks" on public.vehicle_health_checks for update to authenticated
using (status='draft' and garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'))
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));

commit;
