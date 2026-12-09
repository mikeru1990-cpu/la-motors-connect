-- Build 321 review candidate. Requires verified foundation, job costing,
-- repair approvals, approved-repair quotations and payment ledger.
-- Run only after inspecting existing duplicates; no rows are modified by this script.
begin;
-- Abort rather than silently consolidate pre-existing invoice duplicates.
do $$
begin
 if exists(select 1 from public.invoices where job_id is not null and status<>'void'
 group by garage_id,job_id having count(*)>1) then
  raise exception 'Duplicate active job invoices exist: reconcile manually before activation';
 end if;
end;
$$;
create unique index invoices_one_active_job_uidx on public.invoices(garage_id,job_id)
where job_id is not null and status<>'void';

alter table public.invoices add column billing_lines jsonb;
alter table public.invoices add column billing_net_pence bigint;
alter table public.invoices add column billing_vat_pence bigint;
alter table public.invoices add constraint invoices_billing_totals_check check (
 (billing_lines is null and billing_net_pence is null and billing_vat_pence is null) or
 (billing_lines is not null and billing_net_pence is not null and billing_vat_pence is not null
 and billing_net_pence>=0 and billing_vat_pence>=0 and amount*100=billing_net_pence+billing_vat_pence)
);

-- Internal costs are intentionally excluded from customer-visible invoice lines.
-- Recompute all amounts from authorised sources under the caller's RLS permissions.
create or replace function private.reconciled_job_lines(gid uuid,jid uuid,cost_choices jsonb,extra_choices jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare c record; a record; l record; choice jsonb; choices_found bigint;
 rate integer; net bigint; tax bigint; gross bigint; result jsonb:='[]'::jsonb;
begin
 if auth.uid() is null or gid is distinct from private.active_garage_id() or
 not coalesce(private.has_garage_permission(gid,'finance'),false) or
 not coalesce(private.has_garage_permission(gid,'workshop'),false) then raise exception 'Finance and workshop access required'; end if;
 if jsonb_typeof(cost_choices) is distinct from 'array' or jsonb_typeof(extra_choices) is distinct from 'array' then raise exception 'Explicit billing choices required'; end if;
 if jsonb_array_length(cost_choices)>1000 or jsonb_array_length(extra_choices)>1000 then raise exception 'Too many billing lines'; end if;
 for c in select * from public.job_cost_items where garage_id=gid and job_id=jid order by id loop
  select count(*) into choices_found from jsonb_array_elements(cost_choices) x where x->>'id'=c.id::text;
  if choices_found<>1 then raise exception 'Classify every cost item'; end if;
  select x into choice from jsonb_array_elements(cost_choices) x where x->>'id'=c.id::text;
  if choice->>'mode'='cost_only' then continue; end if;
  if choice->>'mode' is distinct from 'original' then raise exception 'Invalid cost classification'; end if;
  rate:=(choice->>'vat_bps')::integer;
  if rate is null or rate not in (0,500,2000) then raise exception 'Select VAT treatment'; end if;
  net:=round(c.quantity*c.unit_price*100);tax:=round(net::numeric*rate/10000);
  result:=result||jsonb_build_array(jsonb_build_object('source','cost:'||c.id,'description',c.description,'net_pence',net,'vat_pence',tax,'gross_pence',net+tax,'vat_bps',rate));
 end loop;
 for a in select * from public.repair_approval_requests where garage_id=gid and job_id=jid and not withdraw_requested order by id loop
  if a.decisions is null then raise exception 'Resolve outstanding customer approval first'; end if;
  for l in select value as line, ordinality-1 as idx from jsonb_array_elements(a.lines) with ordinality loop
   if a.decisions->>(l.idx::integer) is distinct from 'approve' then continue; end if;
   select count(*) into choices_found from jsonb_array_elements(extra_choices) x where x->>'id'=a.id::text and x->>'index'=l.idx::text;
   if choices_found<>1 then raise exception 'Select VAT for every authorised item'; end if;
   select x into choice from jsonb_array_elements(extra_choices) x where x->>'id'=a.id::text and x->>'index'=l.idx::text;
   rate:=(choice->>'vat_bps')::integer;
   if rate is null or rate not in (0,500,2000) then raise exception 'Select VAT treatment'; end if;
   gross:=(l.line->>'amount_pence')::bigint;
   net:=round(gross::numeric*10000/(10000+rate));
   result:=result||jsonb_build_array(jsonb_build_object('source','approval:'||a.id||':'||l.idx,'description',l.line->>'description','net_pence',net,'vat_pence',gross-net,'gross_pence',gross,'vat_bps',rate));
  end loop;
 end loop;
 if jsonb_array_length(result)=0 then raise exception 'No billable work'; end if;
 return result;
end;
$$;
revoke all on function private.reconciled_job_lines(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function private.reconciled_job_lines(uuid,uuid,jsonb,jsonb) to authenticated;

-- No browser-supplied invoice totals or costs are authoritative. The review snapshot
-- must match the current server computation, including descriptions and VAT.
-- This is an activation candidate, not a production migration.
create or replace function public.issue_reconciled_job_invoice(target_job uuid,cost_choices jsonb,extra_choices jsonb,reviewed_lines jsonb)
returns uuid language plpgsql security invoker set search_path=''
as $$
declare gid uuid; j public.job_cards%rowtype; lines jsonb; n bigint; v bigint; inv_id uuid; existing public.invoices%rowtype;
begin
 gid:=private.active_garage_id();
 if auth.uid() is null or gid is null or not coalesce(private.has_garage_permission(gid,'finance'),false)
 or not coalesce(private.has_garage_permission(gid,'workshop'),false) then raise exception 'Finance and workshop access required'; end if;
 if not exists(select 1 from public.garages g where g.id=gid and g.currency='GBP' and g.status='active') then raise exception 'Active GBP garage required'; end if;
 select * into j from public.job_cards where id=target_job and garage_id=gid for update;
 if not found or j.status not in ('ready','completed') then raise exception 'Job must be ready or completed before invoicing'; end if;
 select * into existing from public.invoices where garage_id=gid and job_id=target_job and status<>'void';
 if found then
  if existing.billing_lines=reviewed_lines then return existing.id; end if;
  raise exception 'An active invoice already exists for this job';
 end if;
 lines:=private.reconciled_job_lines(gid,target_job,cost_choices,extra_choices);
 if lines is distinct from reviewed_lines then raise exception 'Billing data changed; refresh and review again'; end if;
 if exists(select 1 from public.quotes q where q.garage_id=gid and q.job_id=target_job and q.repair_approval_id is null and q.status='sent') then raise exception 'Resolve outstanding quotations before billing'; end if;
 if (select count(*) from public.quotes q where q.garage_id=gid and q.job_id=target_job and q.repair_approval_id is null and q.status='accepted')>1 then raise exception 'Multiple accepted quotations require reconciliation'; end if;
 if exists(select 1 from public.quotes q where q.garage_id=gid and q.job_id=target_job and q.repair_approval_id is null and q.status='accepted' and q.amount*100<>(select coalesce(sum((x->>'gross_pence')::bigint),0) from jsonb_array_elements(lines) x where x->>'source' like 'cost:%')) then raise exception 'Original billable work differs from accepted quote'; end if;
 select sum((x->>'net_pence')::bigint),sum((x->>'vat_pence')::bigint) into n,v from jsonb_array_elements(lines) x;
 if n+v<=0 or n+v>9999999999 then raise exception 'Invoice amount outside supported range'; end if;
 insert into public.invoices(garage_id,job_id,user_id,customer_id,vehicle_id,customer_name,phone,registration,vehicle,description,amount,status,due_date,billing_lines,billing_net_pence,billing_vat_pence)
 values(gid,j.id,j.user_id,j.customer_id,j.vehicle_id,j.customer_name,j.phone,j.registration,j.vehicle,'Reconciled workshop charges',(n+v)::numeric/100,'unpaid',current_date+7,lines,n,v)
 returning id into inv_id;
 return inv_id;
end;
$$;
revoke all on function public.issue_reconciled_job_invoice(uuid,jsonb,jsonb,jsonb) from public,anon;
-- Intentionally do not grant execution yet: requires live RLS and concurrency verification,
-- plus review of all legacy invoice creation paths and direct column writes.
revoke all on function public.issue_reconciled_job_invoice(uuid,jsonb,jsonb,jsonb) from authenticated;
commit;
