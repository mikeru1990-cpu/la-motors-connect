-- Garage OS 319: review candidate, after verified repair-approvals.sql.
-- Approved extras are not necessarily the entire job. Do not automatically bill them.
begin;
alter table public.quotes add column repair_approval_id uuid references public.repair_approval_requests(id);
alter table public.quotes add column approved_repair_lines jsonb;
create unique index quotes_repair_approval_uidx on public.quotes(repair_approval_id) where repair_approval_id is not null;
alter table public.quotes add constraint quotes_approved_repair_shape check (
 (repair_approval_id is null and approved_repair_lines is null) or
 (repair_approval_id is not null and approved_repair_lines is not null and private.valid_repair_lines(approved_repair_lines) and status in ('draft','expired'))
);
-- Trigger independently checks source and replaces all client-supplied financial values.
-- Ordinary quotes remain unchanged. Approval-linked quotes are review-only and cannot be billed by the legacy acceptance path.
create or replace function private.guard_approved_repair_quote()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare a public.repair_approval_requests%rowtype; j public.job_cards%rowtype;
 selected_lines jsonb; amount_pence bigint;
begin
 if tg_op='DELETE' then
  if old.repair_approval_id is not null then raise exception 'Keep the approval-linked quotation for audit'; end if;
  return old;
 end if;
 if tg_op='UPDATE' then
  if old.repair_approval_id is null then
   if new.repair_approval_id is not null or new.approved_repair_lines is not null then raise exception 'Use approval quotation creation'; end if;
   return new;
  end if;
  if (to_jsonb(new)-'status'-'updated_at') is distinct from (to_jsonb(old)-'status'-'updated_at') then
   raise exception 'Authorised quotation terms are immutable';
  end if;
  if new.status not in ('draft','expired') or (old.status='expired' and new.status<>'expired') then
   raise exception 'Approval-linked quotations require a reconciled billing workflow';
  end if;
  return new;
 end if;
 if new.repair_approval_id is null then return new; end if;
 if auth.uid() is null or new.garage_id is distinct from private.active_garage_id() or
    not coalesce(private.has_garage_permission(new.garage_id,'finance'),false) then
  raise exception 'Finance access required';
 end if;
 select * into a from public.repair_approval_requests where id=new.repair_approval_id and garage_id=new.garage_id;
 if not found or a.withdraw_requested or a.decisions is null then raise exception 'Completed customer authorisation required'; end if;
 select * into j from public.job_cards where id=a.job_id and garage_id=a.garage_id;
 if not found or j.user_id is distinct from a.recipient_id or j.status='cancelled' then raise exception 'Customer or job no longer matches authorisation'; end if;
 if exists(select 1 from public.invoices i where i.garage_id=a.garage_id and i.job_id=a.job_id and i.status<>'void') then
  raise exception 'Existing invoice for this job: reconcile before preparing additional work';
 end if;
 -- Ordered snapshot includes only explicitly approved lines; never recalculate or add VAT to the agreed gross price.
 select jsonb_agg(x.line order by x.ord),sum((x.line->>'amount_pence')::bigint)
 into selected_lines,amount_pence
 from jsonb_array_elements(a.lines) with ordinality as x(line,ord)
 where a.decisions->>(x.ord::integer-1)='approve';
 if selected_lines is null then raise exception 'No work was approved'; end if;
 new.garage_id:=a.garage_id; new.job_id:=j.id; new.user_id:=a.recipient_id;
 new.customer_id:=j.customer_id; new.vehicle_id:=j.vehicle_id;
 new.customer_name:=j.customer_name; new.phone:=j.phone; new.registration:=a.registration; new.vehicle:=a.vehicle;
 new.description:='Approved additional repairs only — review against original job before invoicing';
 new.amount:=amount_pence::numeric/100; new.approved_repair_lines:=selected_lines;
 new.status:='draft'; new.valid_until:=null;
 return new;
end;
$$;
revoke all on function private.guard_approved_repair_quote() from public,anon;
grant execute on function private.guard_approved_repair_quote() to authenticated;
create trigger approved_repair_quote_guard before insert or update or delete on public.quotes
for each row execute function private.guard_approved_repair_quote();

-- Idempotent insert, unique source, atomic database operation. RLS remains in force.
create or replace function public.prepare_approved_repair_quote(request_id uuid)
returns uuid language plpgsql security invoker set search_path=''
as $$
declare a public.repair_approval_requests%rowtype; result_id uuid; gid uuid;
begin
 gid:=private.active_garage_id();
 if auth.uid() is null or gid is null or not coalesce(private.has_garage_permission(gid,'finance'),false) then
  raise exception 'Finance access required';
 end if;
 select * into a from public.repair_approval_requests where id=request_id and garage_id=gid;
 if not found then raise exception 'Approval not available'; end if;
 -- Serialize repeated conversion calls for this source. Unique index is an independent backstop.
 perform pg_advisory_xact_lock(hashtextextended(a.id::text,319));
 select id into result_id from public.quotes where repair_approval_id=a.id and garage_id=gid;
 if found then return result_id; end if;
 if exists(select 1 from public.invoices i where i.garage_id=gid and i.job_id=a.job_id and i.status<>'void') then
  raise exception 'Existing invoice for this job: reconcile it before preparing an additional quotation';
 end if;
 insert into public.quotes(garage_id,job_id,repair_approval_id,customer_name,registration,description,amount,status)
 values(gid,a.job_id,a.id,'Pending source validation','','',0,'draft')
 returning id into result_id;
 return result_id;
end;
$$;
revoke all on function public.prepare_approved_repair_quote(uuid) from public,anon;
grant execute on function public.prepare_approved_repair_quote(uuid) to authenticated;
commit;
