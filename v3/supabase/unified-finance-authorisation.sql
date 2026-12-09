-- Build 325 review candidate. Apply only after the commercial foundation and 321/324
-- on a disposable verified database. No invoice is created by quote authorisation.
begin;
alter table public.quotes add column authorised_at timestamptz;
alter table public.quotes add column authorised_by uuid references auth.users(id);
create unique index quotes_one_sent_or_accepted_job_uidx on public.quotes(garage_id,job_id)
where job_id is not null and repair_approval_id is null and status in ('sent','accepted');

-- Privileged operation lives outside the exposed API schema; only a narrowly
-- scoped invoker wrapper is published. Explicit ownership checks replace legacy global staff logic.
create or replace function private.authorise_customer_quote(target_quote uuid,expected_garage uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare q public.quotes%rowtype; j public.job_cards%rowtype; uid uuid;
begin
 uid:=auth.uid();
 if uid is null or expected_garage is null then raise exception 'Quote not available'; end if;
 select * into q from public.quotes where id=target_quote and garage_id=expected_garage and user_id=uid;
 if not found or q.job_id is null or q.repair_approval_id is not null then raise exception 'Quote not available'; end if;
 select * into j from public.job_cards where id=q.job_id and garage_id=expected_garage and user_id=uid for update;
 if not found or j.status='cancelled' then raise exception 'Quote not available'; end if;
 select * into q from public.quotes where id=target_quote and garage_id=expected_garage and user_id=uid and job_id=j.id for update;
 if not found or q.repair_approval_id is not null then raise exception 'Quote not available'; end if;
 if not exists(select 1 from public.garages g where g.id=expected_garage and g.status='active' and g.customer_portal) then raise exception 'Quote not available'; end if;
 if q.status='accepted' then return q.id; end if;
 if q.status<>'sent' or q.amount<=0 or q.valid_until is null or q.valid_until<(now() at time zone 'Europe/London')::date then raise exception 'Quote is unavailable or expired'; end if;
 if j.status='completed' or exists(select 1 from public.invoices i where i.garage_id=expected_garage and i.job_id=j.id and i.status<>'void') then raise exception 'Contact the garage to reconcile this job'; end if;
 update public.quotes set status='accepted',authorised_at=clock_timestamp(),authorised_by=uid where id=q.id and garage_id=expected_garage;
 return q.id;
end;
$$;
revoke all on function private.authorise_customer_quote(uuid,uuid) from public,anon;
grant execute on function private.authorise_customer_quote(uuid,uuid) to authenticated;
create or replace function public.authorise_my_quote(quote_id uuid,expected_garage uuid)
returns uuid language sql security invoker set search_path=''
as $$ select private.authorise_customer_quote(quote_id,expected_garage) $$;
revoke all on function public.authorise_my_quote(uuid,uuid) from public,anon;
grant execute on function public.authorise_my_quote(uuid,uuid) to authenticated;

-- Retire legacy invoice-producing customer RPC in commercial installations.
create or replace function public.accept_my_quote(quote_id uuid)
returns bigint language plpgsql security invoker set search_path=''
as $$
begin
 raise exception 'Refresh My Garage to use the updated quote authorisation workflow';
end;
$$;
revoke all on function public.accept_my_quote(uuid) from public,anon,authenticated;

-- Commercial quote terms are fixed once sent. Staff may send or withdraw
-- draft/sent quotes but cannot impersonate a customer. Keep historical accepted rows.
create or replace function private.guard_commercial_quote()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare j public.job_cards%rowtype;
begin
 if tg_op='INSERT' then
  if auth.uid() is null or new.garage_id is distinct from private.active_garage_id() or not coalesce(private.has_garage_permission(new.garage_id,'finance'),false) then raise exception 'Finance access required'; end if;
  select * into j from public.job_cards where id=new.job_id and garage_id=new.garage_id;
  if not found or j.status='cancelled' then raise exception 'A same-garage workshop job is required'; end if;
  if new.user_id is not null and new.user_id is distinct from j.user_id then raise exception 'Quote customer must match job'; end if;
  new.user_id:=j.user_id; new.customer_id:=j.customer_id; new.vehicle_id:=j.vehicle_id;
  if new.status<>'draft' or new.authorised_at is not null or new.authorised_by is not null then raise exception 'New quotations must be drafts'; end if;
  return new;
 end if;
 if tg_op='DELETE' then
  if old.status<>'draft' or old.repair_approval_id is not null then raise exception 'Preserve issued quotation history'; end if;
  return old;
 end if;
 if old.status<>'draft' and (to_jsonb(new)-'status'-'updated_at'-'authorised_at'-'authorised_by') is distinct from (to_jsonb(old)-'status'-'updated_at'-'authorised_at'-'authorised_by') then raise exception 'Issued quotation terms cannot be changed'; end if;
 if new.status='accepted' and old.status<>'accepted' then
  if old.status<>'sent' or new.authorised_at is null or new.authorised_by is distinct from auth.uid() or new.user_id is distinct from auth.uid() then raise exception 'Customer authorisation required'; end if;
 elsif new.authorised_at is distinct from old.authorised_at or new.authorised_by is distinct from old.authorised_by then raise exception 'Authorisation record is immutable';
 end if;
 if new.status is distinct from old.status and not ((old.status='draft' and new.status in ('sent','expired')) or (old.status='sent' and new.status in ('accepted','declined','expired'))) then raise exception 'Invalid quotation transition'; end if;
 if new.status='sent' and old.status<>'sent' and (new.amount<=0 or new.valid_until is null or new.valid_until<(now() at time zone 'Europe/London')::date or new.job_id is null or new.user_id is null) then raise exception 'A positive, dated, customer-linked job quotation is required'; end if;
 return new;
end;
$$;
revoke all on function private.guard_commercial_quote() from public,anon;
grant execute on function private.guard_commercial_quote() to authenticated;
create trigger commercial_quote_guard before insert or update or delete on public.quotes
for each row execute function private.guard_commercial_quote();

-- Prevent direct client acceptance / forgery, and direct invoice creation.
-- Existing payment updates remain available. Reconciled issuance stays disabled
-- until privilege/concurrency tests and the VAT registration review are complete.
revoke update,delete on public.quotes from authenticated,anon,public;
grant update(status) on public.quotes to authenticated;
-- Direct status updates cannot stamp authorised_by/at, so only the private operation accepts.
revoke insert,delete on public.invoices from authenticated,anon,public;
-- Retire old customer finance policies; the commercial foundation's scoped
-- policies remain in effect, subject to live policy audit.
drop policy if exists "customers read own quotes" on public.quotes;
drop policy if exists "customers read own invoices" on public.invoices;
commit;
