-- Build 320 review candidate. Requires verified commercial foundation.
-- No historical payment events are fabricated. Existing paid invoices stay legacy paid.
begin;
alter table public.invoices add column recorded_payment_pence bigint;
alter table public.invoices add constraint invoices_recorded_payment_bounds check (
 recorded_payment_pence is null or (recorded_payment_pence>0 and recorded_payment_pence<=amount*100)
);
create unique index invoices_id_garage_uidx on public.invoices(id,garage_id);

create table public.invoice_payments (
 id uuid primary key default gen_random_uuid(),
 garage_id uuid not null references public.garages(id),
 invoice_id uuid not null,
 amount_pence bigint not null check(amount_pence>0 and amount_pence<=9999999999),
 method text not null check(method in ('cash','card','bank_transfer','other')),
 reference text not null default '' check(length(reference)<=120),
 received_on date not null,
 recorded_at timestamptz not null default now(),
 recorded_by uuid not null references auth.users(id),
 foreign key(invoice_id,garage_id) references public.invoices(id,garage_id)
);
create index invoice_payments_invoice_idx on public.invoice_payments(garage_id,invoice_id,recorded_at);
alter table public.invoice_payments enable row level security;
revoke all on public.invoice_payments from public,anon,authenticated;
grant select on public.invoice_payments to authenticated;
grant insert(id,garage_id,invoice_id,amount_pence,method,reference,received_on) on public.invoice_payments to authenticated;
create policy "finance read payments" on public.invoice_payments for select to authenticated
using(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
create policy "finance record payments" on public.invoice_payments for insert to authenticated
with check(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance') and recorded_by=auth.uid());

create or replace function private.guard_invoice_payment()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare inv public.invoices%rowtype; paid bigint;
begin
 if auth.uid() is null or new.garage_id is distinct from private.active_garage_id()
 or not coalesce(private.has_garage_permission(new.garage_id,'finance'),false) then raise exception 'Finance access required'; end if;
 select * into inv from public.invoices where id=new.invoice_id and garage_id=new.garage_id for update;
 if not found or inv.status<>'unpaid' or inv.amount<=0 then raise exception 'Only positive unpaid invoices can receive payments'; end if;
 if not exists(select 1 from public.garages g where g.id=new.garage_id and g.currency='GBP') then raise exception 'GBP invoice required'; end if;
 select coalesce(sum(amount_pence),0) into paid from public.invoice_payments where garage_id=new.garage_id and invoice_id=new.invoice_id;
 if paid<>coalesce(inv.recorded_payment_pence,0) then raise exception 'Ledger mismatch; reconcile before recording'; end if;
 if new.amount_pence<=0 or paid+new.amount_pence>inv.amount*100 then raise exception 'Payment exceeds remaining balance'; end if;
 if new.received_on>current_date then raise exception 'Payment date cannot be in the future'; end if;
 new.reference:=trim(new.reference); new.recorded_by:=auth.uid(); new.recorded_at:=clock_timestamp();
 return new;
end;
$$;
revoke all on function private.guard_invoice_payment() from public,anon;
grant execute on function private.guard_invoice_payment() to authenticated;
create trigger invoice_payment_guard before insert on public.invoice_payments for each row execute function private.guard_invoice_payment();

-- Once a ledger exists, prevent direct legacy status changes or alterations of invoice terms.
create or replace function private.guard_invoice_ledger()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare total bigint; expected_status text;
begin
 if tg_op='INSERT' then
  if new.recorded_payment_pence is not null then raise exception 'Use payment ledger'; end if;
  return new;
 end if;
 if old.recorded_payment_pence is null and new.recorded_payment_pence is null then return new; end if;
 if (to_jsonb(new)-'recorded_payment_pence'-'status'-'paid_at'-'updated_at') is distinct from
    (to_jsonb(old)-'recorded_payment_pence'-'status'-'paid_at'-'updated_at') then raise exception 'Invoice terms are locked once payments are recorded'; end if;
 select coalesce(sum(amount_pence),0) into total from public.invoice_payments where garage_id=old.garage_id and invoice_id=old.id;
 if total<=0 or new.recorded_payment_pence is distinct from total then raise exception 'Invoice balance must match ledger'; end if;
 expected_status:=case when total=old.amount*100 then 'paid' else 'unpaid' end;
 if new.status is distinct from expected_status then raise exception 'Invoice status must match ledger'; end if;
 if expected_status='paid' then
  new.paid_at:=case when old.status='paid' then old.paid_at else clock_timestamp() end;
 else new.paid_at:=null;
 end if;
 return new;
end;
$$;
revoke all on function private.guard_invoice_ledger() from public,anon;
grant execute on function private.guard_invoice_ledger() to authenticated;
create trigger invoice_ledger_guard before insert or update on public.invoices for each row execute function private.guard_invoice_ledger();

create or replace function private.sync_invoice_payment()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare total bigint;
begin
 select coalesce(sum(amount_pence),0) into total from public.invoice_payments where garage_id=new.garage_id and invoice_id=new.invoice_id;
 update public.invoices set recorded_payment_pence=total,
 status=case when total=amount*100 then 'paid' else 'unpaid' end
 where id=new.invoice_id and garage_id=new.garage_id;
 if not found then raise exception 'Invoice balance could not be updated'; end if;
 return new;
end;
$$;
revoke all on function private.sync_invoice_payment() from public,anon;
grant execute on function private.sync_invoice_payment() to authenticated;
create trigger invoice_payment_sync after insert on public.invoice_payments for each row execute function private.sync_invoice_payment();

-- Stable request UUID allows a network retry to return the same receipt without another payment.
create or replace function public.record_invoice_payment(request_id uuid,target_invoice uuid,pence bigint,payment_method text,payment_reference text,payment_date date)
returns uuid language plpgsql security invoker set search_path=''
as $$
declare gid uuid; existing public.invoice_payments%rowtype;
begin
 gid:=private.active_garage_id();
 if auth.uid() is null or gid is null or not coalesce(private.has_garage_permission(gid,'finance'),false) then raise exception 'Finance access required'; end if;
 if request_id is null then raise exception 'Payment request ID required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,320));
 select * into existing from public.invoice_payments where id=request_id and garage_id=gid;
 if found then
  if existing.invoice_id is distinct from target_invoice or existing.amount_pence is distinct from pence or existing.method is distinct from payment_method or existing.reference is distinct from trim(coalesce(payment_reference,'')) or existing.received_on is distinct from payment_date then raise exception 'Payment request ID already used with different details'; end if;
  return existing.id;
 end if;
 insert into public.invoice_payments(id,garage_id,invoice_id,amount_pence,method,reference,received_on)
 values(request_id,gid,target_invoice,pence,payment_method,coalesce(payment_reference,''),payment_date);
 return request_id;
end;
$$;
revoke all on function public.record_invoice_payment(uuid,uuid,bigint,text,text,date) from public,anon;
grant execute on function public.record_invoice_payment(uuid,uuid,bigint,text,text,date) to authenticated;
commit;
