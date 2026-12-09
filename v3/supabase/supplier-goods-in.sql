-- Build 326 review candidate: match goods-in to a saved purchase order.
-- Requires verified supplier-purchasing.sql. No historical stock is reconstructed.
begin;
create unique index supplier_purchase_orders_id_garage_uidx on public.supplier_purchase_orders(id,garage_id);
create table public.supplier_goods_receipts (
 id uuid primary key,
 garage_id uuid not null references public.garages(id),
 order_id uuid not null,
 part_id uuid not null,
 quantity numeric(10,2) not null check(quantity>0),
 delivery_reference text not null check(length(trim(delivery_reference)) between 1 and 120),
 received_at timestamptz not null default now(),
 received_by uuid not null default auth.uid() references auth.users(id),
 foreign key(order_id,garage_id) references public.supplier_purchase_orders(id,garage_id),
 foreign key(part_id,garage_id) references public.inventory_parts(id,garage_id),
 unique(order_id,part_id,delivery_reference)
);
create index goods_receipts_order_idx on public.supplier_goods_receipts(garage_id,order_id,part_id);
alter table public.supplier_goods_receipts enable row level security;
revoke all on public.supplier_goods_receipts from public,anon,authenticated;
grant select on public.supplier_goods_receipts to authenticated;
grant insert(id,garage_id,order_id,part_id,quantity,delivery_reference) on public.supplier_goods_receipts to authenticated;
create policy "purchasing read goods receipts" on public.supplier_goods_receipts for select to authenticated
using(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'purchasing'));
create policy "purchasing insert goods receipts" on public.supplier_goods_receipts for insert to authenticated
with check(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'purchasing') and received_by=auth.uid());

create or replace function private.validate_supplier_receipt()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare o public.supplier_purchase_orders%rowtype; ordered_qty numeric; received_qty numeric;
begin
 if auth.uid() is null or new.garage_id is distinct from private.active_garage_id()
 or not coalesce(private.has_garage_permission(new.garage_id,'purchasing'),false) then raise exception 'Purchasing access required'; end if;
 select * into o from public.supplier_purchase_orders where id=new.order_id and garage_id=new.garage_id for update;
 if not found or o.status<>'ordered' then raise exception 'Only placed orders can receive goods'; end if;
 select (x->>'quantity')::numeric into ordered_qty from jsonb_array_elements(o.lines) x where x->>'part_id'=new.part_id::text;
 if ordered_qty is null then raise exception 'Part not on this order'; end if;
 select coalesce(sum(quantity),0) into received_qty from public.supplier_goods_receipts
 where garage_id=new.garage_id and order_id=new.order_id and part_id=new.part_id;
 if new.quantity<=0 or received_qty+new.quantity>ordered_qty then raise exception 'Receipt exceeds outstanding order quantity'; end if;
 new.delivery_reference:=lower(trim(new.delivery_reference));
 new.received_by:=auth.uid();new.received_at:=clock_timestamp();
 return new;
end;
$$;
revoke all on function private.validate_supplier_receipt() from public,anon;
grant execute on function private.validate_supplier_receipt() to authenticated;
create trigger supplier_receipt_validate before insert on public.supplier_goods_receipts
for each row execute function private.validate_supplier_receipt();

-- AFTER INSERT is intentional: a conflict/no-op must never increase inventory.
create or replace function private.post_supplier_receipt()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 perform public.adjust_inventory_part(new.part_id,new.quantity,'receive',null,'PO '||new.order_id::text||' receipt '||new.id::text||' / '||new.delivery_reference);
 return new;
end;
$$;
revoke all on function private.post_supplier_receipt() from public,anon;
grant execute on function private.post_supplier_receipt() to authenticated;
create trigger supplier_receipt_post after insert on public.supplier_goods_receipts
for each row execute function private.post_supplier_receipt();

create or replace function private.prevent_received_order_cancellation()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 if new.status='cancelled' and exists(select 1 from public.supplier_goods_receipts r where r.garage_id=old.garage_id and r.order_id=old.id) then
  raise exception 'Order already has receipts; reconcile returns before cancellation';
 end if;
 return new;
end;
$$;
revoke all on function private.prevent_received_order_cancellation() from public,anon;
grant execute on function private.prevent_received_order_cancellation() to authenticated;
create trigger supplier_order_receipt_guard before update on public.supplier_purchase_orders
for each row execute function private.prevent_received_order_cancellation();

create or replace function public.receive_supplier_order_line(request_id uuid,expected_garage uuid,target_order uuid,target_part uuid,received_quantity numeric,delivery_note text)
returns uuid language plpgsql security invoker set search_path=''
as $$
declare gid uuid; prior public.supplier_goods_receipts%rowtype; ref text;
begin
 gid:=private.active_garage_id();ref:=lower(trim(coalesce(delivery_note,'')));
 if auth.uid() is null or gid is null or gid is distinct from expected_garage
 or not coalesce(private.has_garage_permission(gid,'purchasing'),false) then raise exception 'Purchasing access required'; end if;
 if request_id is null or received_quantity is null or received_quantity<=0 or received_quantity>99999999.99 or received_quantity<>round(received_quantity,2) or length(ref) not between 1 and 120 then raise exception 'Valid quantity and delivery reference required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,326));
 select * into prior from public.supplier_goods_receipts where id=request_id and garage_id=gid;
 if found then
  if prior.order_id is distinct from target_order or prior.part_id is distinct from target_part or prior.quantity is distinct from received_quantity or prior.delivery_reference is distinct from ref then raise exception 'Request ID already used for different receipt'; end if;
  return prior.id;
 end if;
 insert into public.supplier_goods_receipts(id,garage_id,order_id,part_id,quantity,delivery_reference)
 values(request_id,gid,target_order,target_part,received_quantity,ref);
 return request_id;
end;
$$;
revoke all on function public.receive_supplier_order_line(uuid,uuid,uuid,uuid,numeric,text) from public,anon;
grant execute on function public.receive_supplier_order_line(uuid,uuid,uuid,uuid,numeric,text) to authenticated;
commit;
