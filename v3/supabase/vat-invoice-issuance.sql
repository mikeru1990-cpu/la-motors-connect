-- Build 332: domestic GBP VAT invoice candidate. Does not enable any garage.
-- Explicit rates: -3 exempt, -2 outside scope, 0 zero, 500 reduced, 2000 standard.
-- Non-VAT mode remains distinct; 0 is its only permitted calculation value.
-- Supply date is the confirmed tax point for this limited workflow; no advance
-- payments, special schemes, exports, reverse charges, discounts or credit notes.
begin;
alter table public.garage_invoice_configuration drop constraint garage_invoice_configuration_mode_check;
alter table public.garage_invoice_configuration add constraint garage_invoice_configuration_mode_check check(mode in ('disabled','non_vat','vat_registered'));
alter table public.garage_invoice_configuration add column vat_number text;
alter table public.garage_invoice_configuration add column vat_effective_date date;
alter table public.garage_invoice_configuration add constraint verified_vat_details_check check (
 (mode='vat_registered' and vat_number is not null and vat_number ~ '^GB[0-9]{9}$' and vat_effective_date is not null)
 or (mode<>'vat_registered' and vat_number is null and vat_effective_date is null)
);
alter table public.invoices drop constraint invoice_snapshot_requires_lines;
alter table public.invoices add constraint invoice_snapshot_requires_lines check (
 issuance_snapshot is null or (billing_lines is not null and billing_net_pence is not null and billing_vat_pence is not null and (
  (issuance_snapshot->>'tax_mode'='non_vat' and billing_vat_pence=0)
  or (issuance_snapshot->>'tax_mode'='vat_registered' and coalesce(issuance_snapshot->>'vat_number','') ~ '^GB[0-9]{9}$' and jsonb_typeof(issuance_snapshot->'line_details')='array')
 ) is true)
);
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
  if rate is null or rate not in (-3,-2,0,500,2000) then raise exception 'Select VAT treatment'; end if;
  net:=round(c.quantity*c.unit_price*100);tax:=round(net::numeric*greatest(rate,0)/10000);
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
   if rate is null or rate not in (-3,-2,0,500,2000) then raise exception 'Select VAT treatment'; end if;
   gross:=(l.line->>'amount_pence')::bigint;
   net:=round(gross::numeric*10000/(10000+greatest(rate,0)));
   result:=result||jsonb_build_array(jsonb_build_object('source','approval:'||a.id||':'||l.idx,'description',l.line->>'description','net_pence',net,'vat_pence',gross-net,'gross_pence',gross,'vat_bps',rate));
  end loop;
 end loop;
 if jsonb_array_length(result)=0 then raise exception 'No billable work'; end if;
 return result;
end;
$$;
revoke all on function private.reconciled_job_lines(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function private.reconciled_job_lines(uuid,uuid,jsonb,jsonb) to authenticated;
create or replace function private.issue_configured_invoice(expected_garage uuid,target_job uuid,cost_choices jsonb,extra_choices jsonb,reviewed_lines jsonb,customer_address text,supply_date date)
returns uuid language plpgsql security definer set search_path=''
as $$
declare gid uuid; g public.garages%rowtype; j public.job_cards%rowtype; existing public.invoices%rowtype; inv_id uuid; snap jsonb; addr text; cfg public.garage_invoice_configuration%rowtype; detail jsonb; taxable bigint; outside_amount bigint; exempt_amount bigint;
begin
 gid:=private.active_garage_id();
 if auth.uid() is null or gid is null or gid is distinct from expected_garage or not coalesce(private.has_garage_permission(gid,'finance'),false) or not coalesce(private.has_garage_permission(gid,'workshop'),false) then raise exception 'Active finance and workshop permission required'; end if;
 select * into g from public.garages where id=gid and status='active' and currency='GBP';
 if not found then raise exception 'Active GBP garage required'; end if;
 select * into cfg from public.garage_invoice_configuration where garage_id=gid and mode in ('non_vat','vat_registered') for share;
 if not found then raise exception 'Invoice tax configuration not confirmed'; end if;
 addr:=trim(coalesce(customer_address,''));
 if length(addr) not between 5 and 500 or supply_date is null or supply_date>(now() at time zone 'Europe/London')::date then raise exception 'Customer billing address and valid supply date required'; end if;
 if cfg.mode='vat_registered' and (cfg.vat_number is null or cfg.vat_effective_date is null or supply_date<cfg.vat_effective_date) then raise exception 'VAT registration must cover the tax point'; end if;
 if length(trim(coalesce(g.legal_name,'')))<2 or length(trim(coalesce(g.address_line_1,'')))<2 or length(trim(coalesce(g.postcode,'')))<2 or (coalesce(g.phone,'')='' and coalesce(g.email,'')='') then raise exception 'Confirm supplier legal name, address and contact details'; end if;
 select * into j from public.job_cards where id=target_job and garage_id=gid for update;
 if not found or j.status not in ('ready','completed') then raise exception 'Job must be ready or completed'; end if;
 select * into existing from public.invoices where garage_id=gid and job_id=j.id and status<>'void';
 if found then
  if existing.billing_lines=reviewed_lines and existing.issuance_snapshot->>'customer_address'=addr and existing.issuance_snapshot->>'supply_date'=supply_date::text then return existing.id; end if;
  raise exception 'An active invoice already exists for this job';
 end if;
 if jsonb_typeof(reviewed_lines) is distinct from 'array' then raise exception 'Review snapshot required'; end if;
 if cfg.mode='non_vat' and exists(select 1 from jsonb_array_elements(reviewed_lines) x where (x->>'vat_bps')::integer is distinct from 0 or (x->>'vat_pence')::bigint is distinct from 0) then raise exception 'Non-VAT invoice cannot charge VAT'; end if;
 -- Existing disabled public RPC remains unavailable to browser users. Its
 -- invoker runs here with the private wrapper owner privileges, with explicit
 -- tenant checks and server-side source recalculation intact.
 inv_id:=public.issue_reconciled_job_invoice(j.id,cost_choices,extra_choices,reviewed_lines);
 -- Quantities and net unit prices are snapped from locked authoritative sources.
 select jsonb_agg(jsonb_build_object('source',x.value->>'source','quantity',coalesce(c.quantity,1),'unit_net_pence',coalesce(round(c.unit_price*100),(x.value->>'net_pence')::numeric),'tax_code',case (x.value->>'vat_bps')::int when -3 then 'exempt' when -2 then 'outside_scope' when 0 then case when cfg.mode='non_vat' then 'non_vat' else 'zero' end when 500 then 'reduced' when 2000 then 'standard' end) order by x.ordinality),coalesce(sum((x.value->>'net_pence')::bigint) filter(where (x.value->>'vat_bps')::int>=0),0),coalesce(sum((x.value->>'net_pence')::bigint) filter(where (x.value->>'vat_bps')::int=-2),0),coalesce(sum((x.value->>'net_pence')::bigint) filter(where (x.value->>'vat_bps')::int=-3),0)
 into detail,taxable,outside_amount,exempt_amount
 from jsonb_array_elements(reviewed_lines) with ordinality x(value,ordinality)
 left join public.job_cost_items c on 'cost:'||c.id::text=x.value->>'source' and c.garage_id=gid and c.job_id=j.id;
 snap:=jsonb_build_object('tax_mode',cfg.mode,'vat_number',cfg.vat_number,'vat_effective_date',cfg.vat_effective_date,'tax_point',supply_date::text,'line_details',detail,'taxable_net_pence',case when cfg.mode='vat_registered' then taxable else 0 end,'outside_scope_pence',outside_amount,'exempt_pence',exempt_amount,'supplier_name',g.legal_name,'supplier_address',concat_ws(', ',nullif(g.address_line_1,''),nullif(g.address_line_2,''),nullif(g.town,''),nullif(g.postcode,''),nullif(g.country,'')),'supplier_phone',g.phone,'supplier_email',g.email,'customer_address',addr,'supply_date',supply_date::text,'issued_by',auth.uid(),'issued_at',clock_timestamp());
 update public.invoices set issuance_snapshot=snap where id=inv_id and garage_id=gid and issuance_snapshot is null;
 if not found then raise exception 'Invoice snapshot failed; no invoice issued'; end if;
 return inv_id;
end;
$$;
revoke all on function private.issue_configured_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) from public,anon;
grant execute on function private.issue_configured_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) to authenticated;
create or replace function public.issue_confirmed_job_invoice(expected_garage uuid,target_job uuid,cost_choices jsonb,extra_choices jsonb,reviewed_lines jsonb,customer_address text,supply_date date)
returns uuid language sql security invoker set search_path=''
as $$ select private.issue_configured_invoice(expected_garage,target_job,cost_choices,extra_choices,reviewed_lines,customer_address,supply_date) $$;
revoke all on function public.issue_confirmed_job_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) from public,anon;
grant execute on function public.issue_confirmed_job_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) to authenticated;
-- Retire the earlier private route; only the configured wrapper remains callable.
revoke all on function private.issue_confirmed_non_vat_invoice(uuid,uuid,jsonb,jsonb,jsonb,text,date) from public,anon,authenticated;
commit;
