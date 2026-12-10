-- Synthetic workflow data only. Execute after all candidate SQL in disposable CI.
\set ON_ERROR_STOP on
begin;
create schema ci;
grant usage on schema ci to anon,authenticated;
create function ci.check_true(ok boolean,label text) returns void language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'FAILED: %',label; end if; raise notice 'PASS: %',label; end;
$$;
create function ci.expect_error(statement text,expected text,label text) returns void language plpgsql security invoker as $$
begin
 begin execute statement;
 exception when others then
   if position(lower(expected) in lower(sqlerrm))>0 then raise notice 'PASS: %',label;return;end if;
   raise exception 'FAILED: % (unexpected error: %)',label,sqlerrm;
 end;
 raise exception 'FAILED: % (unexpected success)',label;
end;
$$;
insert into auth.users(id,email) values
 ('20000000-0000-0000-0000-000000000001','owner-a@example.invalid'),
 ('20000000-0000-0000-0000-000000000002','owner-b@example.invalid'),
 ('20000000-0000-0000-0000-000000000003','customer-a@example.invalid'),
 ('20000000-0000-0000-0000-000000000004','customer-b@example.invalid'),
 ('20000000-0000-0000-0000-000000000005','tech-a@example.invalid');
insert into public.garages(id,slug,name,status) values('10000000-0000-0000-0000-000000000002','ci-garage-b','Fictional Garage B','active');
insert into public.garage_memberships(garage_id,user_id,role) values
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','owner'),
 ('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','owner'),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000005','technician');
insert into public.customers(id,garage_id,name,phone) values('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Private B','07000000002');
insert into public.inventory_parts(id,garage_id,name,supplier,quantity,unit_cost,unit_price) values
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Test part','Test supplier',0,10,20),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Private B part','Test supplier',2,10,20);
set local role anon;
select ci.check_true(exists(select 1 from public.garage_services where garage_id='10000000-0000-0000-0000-000000000001' and code='MOT' and enabled and online_booking),'MOT visible publicly');
insert into public.bookings(id,garage_id,service,registration,preferred_date,customer_name,phone) values('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','MOT Interest','ZZ12 ZZZ',current_date+1,'Guest Test','07000000009');
select ci.expect_error($q$insert into public.bookings(garage_id,service,registration,preferred_date,customer_name,phone,status) values('10000000-0000-0000-0000-000000000001','MOT Interest','ZZ12 ZZZ',current_date+1,'Guest Test','07000000009','completed')$q$,'row-level security','guest cannot create completed booking');
select ci.expect_error($q$insert into public.bookings(garage_id,service,registration,preferred_date,customer_name,phone) values('10000000-0000-0000-0000-000000000002','MOT Interest','ZZ12 ZZZ',current_date+1,'Guest Test','07000000009')$q$,'row-level security','other garage has no enabled MOT service');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',true);
insert into public.bookings(id,garage_id,user_id,service,registration,preferred_date,customer_name,phone) values('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000003','MOT Interest','AB12 CDE',current_date+1,'Synthetic Customer A','07000000003');
select ci.check_true((select count(*) from public.bookings)=1,'customer sees only own booking');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
select ci.check_true((select count(*) from public.bookings)=0,'other garage cannot read bookings');
select ci.expect_error($q$select public.confirm_workshop_booking('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001')$q$,'permission required','other garage cannot convert booking');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
select ci.check_true(not exists(select 1 from public.customers where garage_id='10000000-0000-0000-0000-000000000002'),'garage A cannot read garage B customers');
select public.confirm_workshop_booking('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001') as job_id \gset
select ci.check_true(public.confirm_workshop_booking('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001')=:'job_id'::uuid,'booking conversion retry reuses job');
select ci.check_true((select count(*) from public.job_cards where booking_id='50000000-0000-0000-0000-000000000001')=1,'one linked job');
select ci.check_true(exists(select 1 from public.job_cards where id=:'job_id' and user_id='20000000-0000-0000-0000-000000000003' and job_type='MOT' and customer_id is not null and vehicle_id is not null and scheduled_date=current_date+1),'job inherits identity, vehicle, MOT type and date');
select ci.check_true(exists(select 1 from public.bookings where id='50000000-0000-0000-0000-000000000001' and status='confirmed'),'booking confirmed');
insert into public.vehicle_health_checks(garage_id,job_id,items,status)
select '10000000-0000-0000-0000-000000000001',:'job_id'::uuid,jsonb_object_agg(k,jsonb_build_object('rating','green','notes','')),'completed'
from unnest(array['tyres','brakes','steering','suspension','lights','fluids','battery','exhaust','visibility','warning_lights']) k
returning id as inspection_id \gset
insert into public.repair_approval_requests(garage_id,job_id,inspection_id,summary,lines)
values('10000000-0000-0000-0000-000000000001',:'job_id',:'inspection_id','Synthetic extra repair','[{"description":"Test part","amount_pence":2400},{"description":"Declined extra","amount_pence":1200}]')
returning id as approval_id \gset
insert into public.quotes(id,garage_id,job_id,customer_name,registration,amount,valid_until) values('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',:'job_id','Synthetic Customer A','AB12CDE',45,current_date+7);
update public.quotes set status='sent' where id='60000000-0000-0000-0000-000000000001';
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',true);
select ci.check_true((select count(*) from public.repair_approval_requests)=0,'other customer cannot read approval');
select ci.expect_error($q$select public.authorise_my_quote('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001')$q$,'Quote not available','other customer cannot authorise quote');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',true);
update public.repair_approval_requests set decisions='["approve","decline"]' where id=:'approval_id';
select ci.check_true(exists(select 1 from public.repair_approval_requests where id=:'approval_id' and decisions='["approve","decline"]' and decided_by=auth.uid()),'customer repair decision recorded');
select public.authorise_my_quote('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
select ci.check_true(exists(select 1 from public.quotes where id='60000000-0000-0000-0000-000000000001' and status='accepted'),'original quote authorised');
select ci.check_true((select count(*) from public.invoices)=0,'quote acceptance does not issue an invoice');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
insert into public.supplier_purchase_orders(id,garage_id,supplier_name,lines) values('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Test supplier','[{"part_id":"40000000-0000-0000-0000-000000000001","quantity":3}]');
update public.supplier_purchase_orders set status='ordered' where id='70000000-0000-0000-0000-000000000001';
select public.receive_supplier_order_line('71000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',2,'test delivery');
select public.receive_supplier_order_line('71000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',2,'test delivery');
select ci.check_true((select quantity from public.inventory_parts where id='40000000-0000-0000-0000-000000000001')=2,'goods-in retry increases stock once');
select ci.expect_error($q$select public.receive_supplier_order_line('71000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',2,'another delivery')$q$,'exceeds outstanding','no excessive receipts');
select public.adjust_inventory_part('40000000-0000-0000-0000-000000000001',-1,'use',:'job_id','Synthetic job usage');
select ci.check_true(exists(select 1 from public.job_cost_items where job_id=:'job_id' and quantity=1 and unit_cost=10),'stock usage records job cost');
select ci.check_true((select quantity from public.inventory_parts where id='40000000-0000-0000-0000-000000000001')=1,'stock issue reduces stock');
select ci.check_true(not has_function_privilege('authenticated','public.issue_reconciled_job_invoice(uuid,jsonb,jsonb,jsonb)','execute'),'invoice issuance remains disabled');
-- Actual controlled invoice issuance; synthetic tax config only.
insert into public.job_cost_items(garage_id,job_id,kind,description,quantity,unit_cost,unit_price) values('10000000-0000-0000-0000-000000000001',:'job_id','labour','Test MOT original charge',1,0,45);
update public.job_cards set status='ready' where id=:'job_id';
select jsonb_agg(jsonb_build_object('id',id,'mode',case when kind='labour' then 'original' else 'cost_only' end,'vat_bps',0) order by id) as cost_choices from public.job_cost_items where job_id=:'job_id' \gset
select jsonb_build_array(jsonb_build_object('id',:'approval_id','index',0,'vat_bps',0)) as extra_choices \gset
select private.reconciled_job_lines('10000000-0000-0000-0000-000000000001',:'job_id',:'cost_choices',:'extra_choices') as reviewed_lines \gset
select ci.expect_error(format('select public.issue_confirmed_job_invoice(%L,%L,%L,%L,%L,%L,current_date)','10000000-0000-0000-0000-000000000001',:'job_id',:'cost_choices',:'extra_choices',:'reviewed_lines','Synthetic billing address'),'tax configuration not confirmed','unconfirmed VAT mode blocks issuance');
select ci.expect_error($q$insert into public.garage_invoice_configuration(garage_id,mode,confirmed_at,confirmed_by) values('10000000-0000-0000-0000-000000000001','non_vat',now(),auth.uid())$q$,'permission denied','browser cannot enable invoice configuration');
reset role;
insert into public.garage_invoice_configuration(garage_id,mode,confirmed_at,confirmed_by) values('10000000-0000-0000-0000-000000000001','non_vat',now(),'20000000-0000-0000-0000-000000000001');
set local role authenticated;
select ci.expect_error(format('select public.issue_confirmed_job_invoice(%L,%L,%L,%L,%L,%L,current_date)','10000000-0000-0000-0000-000000000001',:'job_id',:'cost_choices',:'extra_choices','[]','Synthetic billing address'),'Billing data changed','stale review blocked');
select public.issue_confirmed_job_invoice('10000000-0000-0000-0000-000000000001',:'job_id',:'cost_choices',:'extra_choices',:'reviewed_lines','Synthetic billing address',current_date) as invoice_id \gset
select ci.check_true(public.issue_confirmed_job_invoice('10000000-0000-0000-0000-000000000001',:'job_id',:'cost_choices',:'extra_choices',:'reviewed_lines','Synthetic billing address',current_date)=:'invoice_id'::uuid,'invoice retry returns same invoice');
select ci.check_true(exists(select 1 from public.invoices where id=:'invoice_id' and amount=69 and billing_net_pence=6900 and billing_vat_pence=0 and issuance_snapshot->>'customer_address'='Synthetic billing address'),'invoice preserves accepted original and approved extras only');
select ci.expect_error(format('update public.job_cost_items set unit_price=90 where job_id=%L',:'job_id'),'Job is invoiced','billed source cannot be edited');
select ci.expect_error(format('update public.invoices set status=''paid'' where id=%L',:'invoice_id'),'Record payments through the ledger','cannot mark issued invoice paid manually');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000005',true);
select ci.expect_error(format('select public.record_invoice_payment(%L,%L,2000,%L,%L,current_date)','81000000-0000-0000-0000-000000000001',:'invoice_id','cash',''),'Finance access required','technician cannot record payment');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
select public.record_invoice_payment('81000000-0000-0000-0000-000000000001',:'invoice_id',2000,'cash','',current_date);
select public.record_invoice_payment('81000000-0000-0000-0000-000000000001',:'invoice_id',2000,'cash','',current_date);
select ci.check_true(exists(select 1 from public.invoices where id=:'invoice_id' and recorded_payment_pence=2000 and status='unpaid'),'partial payment and retry reconciled');
select ci.expect_error(format('select public.record_invoice_payment(%L,%L,5000,%L,%L,current_date)','81000000-0000-0000-0000-000000000002',:'invoice_id','cash',''),'exceeds remaining balance','overpayment rejected');
select public.record_invoice_payment('81000000-0000-0000-0000-000000000003',:'invoice_id',4900,'card','',current_date);
select ci.check_true(exists(select 1 from public.invoices where id=:'invoice_id' and recorded_payment_pence=6900 and status='paid' and paid_at is not null),'final payment settles invoice');
update public.job_cards set status='completed',technician_notes='SYNTHETIC STAFF ONLY',description='SYNTHETIC PRIVATE DESCRIPTION' where id=:'job_id';
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',true);
select ci.check_true((select count(*) from public.job_cards)=0,'customer cannot read full internal job card rows');
select ci.check_true(exists(select 1 from public.my_service_history('10000000-0000-0000-0000-000000000001') where id=:'job_id' and description=''),'customer receives only safe completed history');
select ci.check_true((select count(*) from public.my_service_history('10000000-0000-0000-0000-000000000002'))=0,'history restricted to selected garage');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',true);
select ci.check_true((select count(*) from public.my_service_history('10000000-0000-0000-0000-000000000001'))=0,'other customer cannot read completed history');
reset role;
-- Test VAT registration with a separate new workshop job, not historical invoice mutation.
update public.garage_invoice_configuration set mode='vat_registered',vat_number='GB123456789',vat_effective_date=current_date-30 where garage_id='10000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
select public.confirm_workshop_booking('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001') as vat_job \gset
insert into public.job_cost_items(garage_id,job_id,kind,description,quantity,unit_cost,unit_price) values
 ('10000000-0000-0000-0000-000000000001',:'vat_job','other','Test qualifying MOT fee',1,0,45),
 ('10000000-0000-0000-0000-000000000001',:'vat_job','part','Test standard-rated parts',2,10,25);
update public.job_cards set status='ready' where id=:'vat_job';
select jsonb_agg(jsonb_build_object('id',id,'mode','original','vat_bps',case when kind='other' then -2 else 2000 end) order by id) as vat_choices from public.job_cost_items where job_id=:'vat_job' \gset
select private.reconciled_job_lines('10000000-0000-0000-0000-000000000001',:'vat_job',:'vat_choices','[]') as vat_lines \gset
select ci.expect_error(format('select public.issue_confirmed_job_invoice(%L,%L,%L,%L,%L,%L,current_date-31)','10000000-0000-0000-0000-000000000001',:'vat_job',:'vat_choices','[]',:'vat_lines','Synthetic VAT billing address'),'VAT registration must cover the tax point','cannot issue for supply before verified VAT registration');
select public.issue_confirmed_job_invoice('10000000-0000-0000-0000-000000000001',:'vat_job',:'vat_choices','[]',:'vat_lines','Synthetic VAT billing address',current_date) as vat_invoice \gset
select ci.check_true(exists(select 1 from public.invoices where id=:'vat_invoice' and amount=105 and billing_net_pence=9500 and billing_vat_pence=1000 and issuance_snapshot->>'tax_mode'='vat_registered' and issuance_snapshot->>'outside_scope_pence'='4500' and issuance_snapshot->>'taxable_net_pence'='5000'),'mixed MOT and standard VAT invoice reconciles');
select ci.check_true(exists(select 1 from public.invoices i cross join lateral jsonb_array_elements(i.issuance_snapshot->'line_details') x where i.id=:'vat_invoice' and x->>'quantity' in ('2','2.00') and x->>'unit_net_pence'='2500' and x->>'tax_code'='standard'),'VAT invoice stores quantity, unit price and tax code');
select ci.check_true(public.issue_confirmed_job_invoice('10000000-0000-0000-0000-000000000001',:'vat_job',:'vat_choices','[]',:'vat_lines','Synthetic VAT billing address',current_date)=:'vat_invoice'::uuid,'VAT issuance retry reuses invoice');
select ci.check_true(exists(select 1 from public.invoices where id=:'invoice_id' and issuance_snapshot->>'tax_mode'='non_vat' and billing_vat_pence=0),'historical non-VAT invoice unchanged');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
select ci.expect_error(format('select public.issue_confirmed_job_invoice(%L,%L,%L,%L,%L,%L,current_date)','10000000-0000-0000-0000-000000000001',:'vat_job',:'vat_choices','[]',:'vat_lines','Synthetic VAT billing address'),'permission required','other garage cannot issue VAT invoice');
reset role;
rollback;
