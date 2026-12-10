-- Build 331 candidate: controlled standard (non-VAT) invoice issuance.
-- No garage is enabled by this migration. VAT registered garages require a separate
-- reviewed VAT invoice workflow; do not treat outside-scope MOTs as zero-rated VAT.
begin;
create table public.garage_invoice_configuration (
 garage_id uuid primary key references public.garages(id),
 mode text not null check(mode in ('disabled','non_vat')),
 confirmed_at timestamptz not null,
 confirmed_by uuid not null references auth.users(id)
);
alter table public.garage_invoice_configuration enable row level security;
revoke all on public.garage_invoice_configuration from public,anon,authenticated;
grant select on public.garage_invoice_configuration to authenticated;
create policy "finance read invoice configuration" on public.garage_invoice_configuration for select to authenticated
using(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
-- Configuration can be enabled only by reviewed administrative migration, not a browser.
alter table public.invoices add column issuance_snapshot jsonb;
alter table public.invoices add constraint invoice_snapshot_requires_lines check(issuance_snapshot is null or (billing_lines is not null and billing_net_pence is not null and billing_vat_pence=0));
-- Ordinary client updates may only affect ledger fields. No new direct invoice insert.
revoke update on public.invoices from authenticated,anon,public;
grant update(recorded_payment_pence,status,paid_at) on public.invoices to authenticated;

create or replace function private.guard_issued_invoice()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 if old.issuance_snapshot is null then return new; end if;
 if (to_jsonb(new)-'recorded_payment_pence'-'status'-'paid_at'-'updated_at') is distinct from
    (to_jsonb(old)-'recorded_payment_pence'-'status'-'paid_at'-'updated_at') then raise exception 'Issued invoice terms are immutable'; end if;
 if old.recorded_payment_pence is null and new.recorded_payment_pence is null and (new.status is distinct from old.status or new.paid_at is distinct from old.paid_at) then raise exception 'Record payments through the ledger; credits require reconciliation'; end if;
 return new;
end;
$$;
revoke all on function private.guard_issued_invoice() from public,anon;
grant execute on function private.guard_issued_invoice() to authenticated;
create trigger issued_invoice_guard before update on public.invoices
for each row execute function private.guard_issued_invoice();

-- Serialize source mutations with issuance using the same parent job lock.
-- Source reassignment is prohibited. Once issued, preserve source records until
-- a reviewed credit/rebill workflow is available. A concurrent conflict can
-- produce a retryable deadlock; no partial invoice is committed.
create or replace function private.guard_billed_job_sources()
returns trigger language plpgsql security definer set search_path=''
as $$
declare gid uuid; jid uuid;
begin
 if tg_op='DELETE' then gid:=old.garage_id;jid:=old.job_id;
 else gid:=new.garage_id;jid:=new.job_id;end if;
 if tg_op='UPDATE' and (new.garage_id is distinct from old.garage_id or new.job_id is distinct from old.job_id) then raise exception 'Billing source identity cannot change'; end if;
 if jid is null then if tg_op='DELETE' then return old;else return new;end if;end if;
 perform 1 from public.job_cards where id=jid and garage_id=gid for update;
 if not found then raise exception 'Billing source job not found'; end if;
 if exists(select 1 from public.invoices where garage_id=gid and job_id=jid and issuance_snapshot is not null and status<>'void') then raise exception 'Job is invoiced; reconcile changes through finance'; end if;
 if tg_op='DELETE' then return old;else return new;end if;
end;
$$;
revoke all on function private.guard_billed_job_sources() from public,anon,authenticated;
create trigger lock_cost_billing_source before insert or update or delete on public.job_cost_items for each row execute function private.guard_billed_job_sources();
create trigger lock_approval_billing_source before insert or update or delete on public.repair_approval_requests for each row execute function private.guard_billed_job_sources();
create trigger lock_quote_billing_source before insert or update or delete on public.quotes for each row execute function private.guard_billed_job_sources();

create or replace function private.issue_confirmed_non_vat_invoice(expected_garage uuid,target_job uuid,cost_choices jsonb,extra_choices jsonb,reviewed_lines jsonb,customer_address text,supply_date date)
returns uuid language plpgsql security definer set search_path=''
as $$
declare gid uuid; g public.garages%rowtype; j public.job_cards%rowtype; existing public.invoices%rowtype; inv_id uuid; snap jsonb; addr text;
begin
 gid:=private.active_garage_id();
 if auth.uid() is null or gid is null or gid is distinct from expected_garage or not coalesce(private.has_garage_permission(gid,'finance'),false) or not coalesce(private.has_garage_permission(gid,'workshop'),false) then raise exception 'Active finance and workshop permission required'; end if;
 select * into g from public.garages where id=gid and status='active' and currency='GBP';
 if not found then raise exception 'Active GBP garage required'; end if;
 perform 1 from public.garage_invoice_configuration where garage_id=gid and mode='non_vat' for share;
 if not found then raise exception 'Invoice tax configuration not confirmed'; end if;
 addr:=trim(coalesce(customer_address,''));
 if length(addr) not between 5 and 500 or supply_date is null or supply_date>(now() at time zone 'Europe/London')::date then raise exception 'Customer billing address and valid supply date required'; end if;
 if length(trim(coalesce(g.legal_name,'')))<2 or length(trim(coalesce(g.address_line_1,'')))<2 or length(trim(coalesce(g.postcode,'')))<2 or (coalesce(g.phone,'')='' and coalesce(g.email,'')='') then raise exception 'Confirm supplier legal name, address and contact details'; end if;
 select * into j from public.job_cards where id=target_job and garage_id=gid for update;
 if not found or j.status not in ('ready','completed') then raise exception 'Job must be ready or completed'; end if;
 select * into existing from public.invoices where garage_id=gid and job_id=j.id and status<>'void';
 if found then
  if existing.billing_lines=reviewed_lines and existing.issuance_snapshot->>'customer_address'=addr and existing.issuance_snapshot->>'supply_date'=supply_date::text then return existing.id; end if;
  raise exception 'An active invoice already exists for this job';
 end if;
 if jsonb_typeof(reviewed_lines) is distinct from 'array' then raise exception 'Review snapshot required'; end if;
 if exists(select 1 from jsonb_array_elements(reviewed_lines) x where (x->>'vat_bps')::integer is distinct from 0 or (x->>'vat_pence')::bigint is distinct from 0) then raise exception 'Non-VAT invoice cannot charge VAT'; end if;
 -- Existing disabled public RPC remains unavailable to browser users. Its
 -- invoker runs here with the private wrapper owner privileges, with explicit
 -- tenant checks and server-side source recalculation intact.
 inv_id:=public.issue_reconciled_job_invoice(j.id,cost_choices,extra_choices,reviewed_lines);
 snap:=jsonb_build_object('tax_mode','non_vat','supplier_name',g.legal_name,'supplier_address',concat_ws(', ',nullif(g.address_line_1,''),nullif(g.address_line_2,''),nullif(g.town,''),nullif(g.postcode,''),nullif(g.country,'')),'supplier_phone',g.phone,'supplier_email',g.email,'customer_address',addr,'supply_date',supply_date::text,'issued_by',auth.uid(),'issued_at',clock_timestamp());
 update public.invoices set issuance_snapshot=snap where id=inv_id and garage_id=gid and issuance_snapshot is null and billing_vat_pence=0;
 if not found then raise exception 'Invoice snapshot failed; no invoice issued'; end if;
 return inv_id;
end;
$$;
revoke all on function private.issue_confirmed_non_vat_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) from public,anon;
grant execute on function private.issue_confirmed_non_vat_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) to authenticated;
create or replace function public.issue_confirmed_job_invoice(expected_garage uuid,target_job uuid,cost_choices jsonb,extra_choices jsonb,reviewed_lines jsonb,customer_address text,supply_date date)
returns uuid language sql security invoker set search_path=''
as $$ select private.issue_confirmed_non_vat_invoice(expected_garage,target_job,cost_choices,extra_choices,reviewed_lines,customer_address,supply_date) $$;
revoke all on function public.issue_confirmed_job_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) from public,anon;
grant execute on function public.issue_confirmed_job_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) to authenticated;
commit;
