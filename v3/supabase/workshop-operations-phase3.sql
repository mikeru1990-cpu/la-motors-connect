-- L.A Motors workshop operations: job costing + parts inventory
-- Safe to run if job-costing.sql was already applied.
-- Staff-only internal data. No customer access.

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

drop policy if exists "staff manage job cost items" on public.job_cost_items;
create policy "staff manage job cost items"
on public.job_cost_items
for all
to authenticated
using ((select public.is_staff()))
with check ((select public.is_staff()));

revoke all on table public.job_cost_items from anon;
grant select, insert, update, delete on table public.job_cost_items to authenticated;

create table if not exists public.inventory_parts (
  id uuid primary key default gen_random_uuid(),
  part_number text,
  name text not null,
  supplier text,
  supplier_part_number text,
  location text,
  quantity numeric(10,2) not null default 0 check (quantity >= 0),
  reorder_level numeric(10,2) not null default 0 check (reorder_level >= 0),
  unit_cost numeric(10,2) not null default 0 check (unit_cost >= 0),
  unit_price numeric(10,2) not null default 0 check (unit_price >= 0),
  notes text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inventory_parts_name_idx
on public.inventory_parts(name);

create index if not exists inventory_parts_part_number_idx
on public.inventory_parts(part_number);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_part_id uuid not null references public.inventory_parts(id) on delete cascade,
  job_id uuid references public.job_cards(id) on delete set null,
  movement_type text not null check (movement_type in ('receive','use','adjust')),
  quantity numeric(10,2) not null check (quantity <> 0),
  unit_cost numeric(10,2) not null default 0,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_part_idx
on public.inventory_movements(inventory_part_id);

create index if not exists inventory_movements_job_idx
on public.inventory_movements(job_id);

alter table public.inventory_parts enable row level security;
alter table public.inventory_movements enable row level security;

drop policy if exists "staff manage inventory parts" on public.inventory_parts;
create policy "staff manage inventory parts"
on public.inventory_parts
for all
to authenticated
using ((select public.is_staff()))
with check ((select public.is_staff()));

drop policy if exists "staff manage inventory movements" on public.inventory_movements;
create policy "staff manage inventory movements"
on public.inventory_movements
for all
to authenticated
using ((select public.is_staff()))
with check ((select public.is_staff()));

revoke all on table public.inventory_parts from anon;
revoke all on table public.inventory_movements from anon;
grant select, insert, update, delete on table public.inventory_parts to authenticated;
grant select, insert, update, delete on table public.inventory_movements to authenticated;

drop trigger if exists inventory_parts_updated_at on public.inventory_parts;
create trigger inventory_parts_updated_at
before update on public.inventory_parts
for each row execute function public.set_updated_at();

create or replace function public.adjust_inventory_part(
  target_part_id uuid,
  quantity_change numeric,
  movement_kind text,
  target_job_id uuid default null,
  movement_note text default ''
)
returns numeric
language plpgsql
security invoker
set search_path=public
as $$
declare
  p public.inventory_parts%rowtype;
  new_quantity numeric;
begin
  if not public.is_staff() then
    raise exception 'Staff access required';
  end if;

  if quantity_change = 0 then
    raise exception 'Quantity change cannot be zero';
  end if;

  if movement_kind not in ('receive','use','adjust') then
    raise exception 'Invalid movement type';
  end if;

  select * into p
  from public.inventory_parts
  where id=target_part_id
  for update;

  if not found then
    raise exception 'Inventory part not found';
  end if;

  new_quantity := p.quantity + quantity_change;
  if new_quantity < 0 then
    raise exception 'Not enough stock';
  end if;

  update public.inventory_parts
  set quantity=new_quantity
  where id=p.id;

  insert into public.inventory_movements(
    inventory_part_id,job_id,movement_type,quantity,unit_cost,note
  )
  values(
    p.id,target_job_id,movement_kind,quantity_change,p.unit_cost,coalesce(movement_note,'')
  );

  if movement_kind='use' and quantity_change < 0 and target_job_id is not null then
    insert into public.job_cost_items(
      job_id,kind,description,quantity,unit_cost,unit_price
    )
    values(
      target_job_id,'part',
      coalesce(nullif(p.part_number,''),'') ||
      case when p.part_number is not null and p.part_number <> '' then ' · ' else '' end ||
      p.name,
      abs(quantity_change),p.unit_cost,p.unit_price
    );
  end if;

  return new_quantity;
end;
$$;

revoke all on function public.adjust_inventory_part(uuid,numeric,text,uuid,text) from public;
revoke all on function public.adjust_inventory_part(uuid,numeric,text,uuid,text) from anon;
grant execute on function public.adjust_inventory_part(uuid,numeric,text,uuid,text) to authenticated;
