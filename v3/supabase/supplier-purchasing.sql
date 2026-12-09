-- Build 322 candidate. Requires verified commercial foundation and workshop operations.
-- Existing inventory stays in place. Purchase orders track ordering, not receipt reconciliation.
begin;
create unique index if not exists inventory_parts_id_garage_uidx on public.inventory_parts(id,garage_id);
alter table public.inventory_movements add constraint inventory_movements_part_tenant_fk
 foreign key(inventory_part_id,garage_id) references public.inventory_parts(id,garage_id);
alter table public.inventory_movements add constraint inventory_movements_job_tenant_fk
 foreign key(job_id,garage_id) references public.job_cards(id,garage_id);
alter table public.job_cost_items add constraint job_cost_items_job_tenant_fk
 foreign key(job_id,garage_id) references public.job_cards(id,garage_id);

-- Replace the original global staff RPC, retaining its signature.
create or replace function public.adjust_inventory_part(
 target_part_id uuid, quantity_change numeric, movement_kind text,
 target_job_id uuid default null, movement_note text default ''
) returns numeric language plpgsql security invoker set search_path=''
as $$
declare gid uuid; p public.inventory_parts%rowtype; new_quantity numeric;
begin
 gid:=private.active_garage_id();
 if auth.uid() is null or gid is null or not (coalesce(private.has_garage_permission(gid,'parts'),false)
 or coalesce(private.has_garage_permission(gid,'purchasing'),false)) then raise exception 'Parts access required'; end if;
 if quantity_change is null or quantity_change=0 or abs(quantity_change)>99999999.99
 or quantity_change<>round(quantity_change,2) then raise exception 'Invalid quantity'; end if;
 if movement_kind is null or movement_kind not in ('receive','use','adjust') then raise exception 'Invalid movement'; end if;
 if movement_kind='receive' and quantity_change<=0 then raise exception 'Receipt must increase stock'; end if;
 if movement_kind='use' then
  if quantity_change>=0 or target_job_id is null or not coalesce(private.has_garage_permission(gid,'workshop'),false)
  or not exists(select 1 from public.job_cards j where j.id=target_job_id and j.garage_id=gid and j.status in ('booked','in_progress','waiting_parts','ready')) then raise exception 'Active same-garage job and stock deduction required'; end if;
 elsif target_job_id is not null then raise exception 'Only job usage can reference a job';
 end if;
 if movement_kind='adjust' and (not coalesce(private.is_garage_manager(gid),false) or length(trim(coalesce(movement_note,'')))=0) then raise exception 'Manager and adjustment reason required'; end if;
 select * into p from public.inventory_parts where id=target_part_id and garage_id=gid and active for update;
 if not found then raise exception 'Active inventory part not found'; end if;
 new_quantity:=p.quantity+quantity_change;
 if new_quantity<0 then raise exception 'Not enough stock'; end if;
 update public.inventory_parts set quantity=new_quantity where id=p.id and garage_id=gid;
 if not found then raise exception 'Stock not updated'; end if;
 insert into public.inventory_movements(garage_id,inventory_part_id,job_id,movement_type,quantity,unit_cost,note)
 values(gid,p.id,target_job_id,movement_kind,quantity_change,p.unit_cost,coalesce(movement_note,''));
 if movement_kind='use' then
  insert into public.job_cost_items(garage_id,job_id,kind,description,quantity,unit_cost,unit_price)
  values(gid,target_job_id,'part',concat_ws(' · ',nullif(p.part_number,''),p.name),abs(quantity_change),p.unit_cost,p.unit_price);
 end if;
 return new_quantity;
end;
$$;
revoke all on function public.adjust_inventory_part(uuid,numeric,text,uuid,text) from public,anon;
grant execute on function public.adjust_inventory_part(uuid,numeric,text,uuid,text) to authenticated;

create table public.supplier_purchase_orders (
 id uuid primary key default gen_random_uuid(),
 garage_id uuid not null references public.garages(id),
 supplier_name text not null check(length(trim(supplier_name)) between 1 and 160),
 lines jsonb not null,
 estimated_total_pence bigint not null check(estimated_total_pence>=0),
 status text not null default 'draft' check(status in ('draft','ordered','cancelled')),
 created_at timestamptz not null default now(),
 created_by uuid not null references auth.users(id),
 status_changed_at timestamptz,
 status_changed_by uuid references auth.users(id),
 check(jsonb_typeof(lines)='array')
);
create index supplier_purchase_orders_garage_idx on public.supplier_purchase_orders(garage_id,created_at desc);
alter table public.supplier_purchase_orders enable row level security;
revoke all on public.supplier_purchase_orders from public,anon,authenticated;
grant select on public.supplier_purchase_orders to authenticated;
grant insert(id,garage_id,supplier_name,lines) on public.supplier_purchase_orders to authenticated;
grant update(status) on public.supplier_purchase_orders to authenticated;
create policy "purchasing read orders" on public.supplier_purchase_orders for select to authenticated
using(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'purchasing'));
create policy "purchasing add orders" on public.supplier_purchase_orders for insert to authenticated
with check(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'purchasing'));
create policy "purchasing change order status" on public.supplier_purchase_orders for update to authenticated
using(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'purchasing'))
with check(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'purchasing'));

create or replace function private.guard_supplier_purchase_order()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare p public.inventory_parts%rowtype; l jsonb; qty numeric; total bigint:=0; snapshots jsonb:='[]'::jsonb; seen uuid[]:='{}';
begin
 if auth.uid() is null or new.garage_id is distinct from private.active_garage_id()
 or not coalesce(private.has_garage_permission(new.garage_id,'purchasing'),false) then raise exception 'Purchasing access required'; end if;
 if tg_op='UPDATE' then
  if old.status='cancelled' or new.status=old.status or not ((old.status='draft' and new.status in ('ordered','cancelled')) or (old.status='ordered' and new.status='cancelled')) then raise exception 'Invalid order status transition'; end if;
  new.status_changed_at:=clock_timestamp();new.status_changed_by:=auth.uid();return new;
 end if;
 if not exists(select 1 from public.garages g where g.id=new.garage_id and g.currency='GBP') then raise exception 'GBP garage required'; end if;
 if jsonb_typeof(new.lines) is distinct from 'array' then raise exception 'Order lines required'; end if;
 if jsonb_array_length(new.lines) not between 1 and 100 then raise exception 'Order must contain 1–100 lines'; end if;
 new.supplier_name:=trim(new.supplier_name);
 for l in select value from jsonb_array_elements(new.lines) loop
  qty:=(l->>'quantity')::numeric;
  if qty is null or qty<=0 or qty>99999999.99 or qty<>round(qty,2) then raise exception 'Invalid order quantity'; end if;
  select * into p from public.inventory_parts where id=(l->>'part_id')::uuid and garage_id=new.garage_id and active;
  if not found or trim(coalesce(p.supplier,'')) is distinct from new.supplier_name then raise exception 'Active same-supplier stock line required'; end if;
  if p.id=any(seen) then raise exception 'Duplicate order line'; end if;seen:=array_append(seen,p.id);
  total:=total+round(qty*p.unit_cost*100)::bigint;
  snapshots:=snapshots||jsonb_build_array(jsonb_build_object('part_id',p.id,'name',p.name,'reference',coalesce(p.supplier_part_number,p.part_number,''),'quantity',qty,'unit_cost',p.unit_cost));
 end loop;
 new.lines:=snapshots;new.estimated_total_pence:=total;new.status:='draft';new.created_at:=clock_timestamp();new.created_by:=auth.uid();
 return new;
end;
$$;
revoke all on function private.guard_supplier_purchase_order() from public,anon;
grant execute on function private.guard_supplier_purchase_order() to authenticated;
create trigger supplier_purchase_order_guard before insert or update on public.supplier_purchase_orders
for each row execute function private.guard_supplier_purchase_order();
commit;
