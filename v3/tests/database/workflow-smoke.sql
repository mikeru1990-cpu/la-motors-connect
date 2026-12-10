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
-- Seed an existing unpaid invoice as database admin for the payment tests.
reset role;
insert into public.invoices(id,garage_id,job_id,user_id,customer_name,registration,amount,status,due_date)
values('80000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',:'job_id','20000000-0000-0000-0000-000000000003','Synthetic Customer A','AB12CDE',69,'unpaid',current_date+7);
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000005',true);
select ci.expect_error($q$select public.record_invoice_payment('81000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001',2000,'cash','',current_date)$q$,'Finance access required','technician cannot record payment');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
select public.record_invoice_payment('81000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001',2000,'cash','',current_date);
select public.record_invoice_payment('81000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001',2000,'cash','',current_date);
select ci.check_true(exists(select 1 from public.invoices where id='80000000-0000-0000-0000-000000000001' and recorded_payment_pence=2000 and status='unpaid'),'partial payment and retry reconciled');
select ci.expect_error($q$select public.record_invoice_payment('81000000-0000-0000-0000-000000000002','80000000-0000-0000-0000-000000000001',5000,'cash','',current_date)$q$,'exceeds remaining balance','overpayment rejected');
select public.record_invoice_payment('81000000-0000-0000-0000-000000000003','80000000-0000-0000-0000-000000000001',4900,'card','',current_date);
select ci.check_true(exists(select 1 from public.invoices where id='80000000-0000-0000-0000-000000000001' and recorded_payment_pence=6900 and status='paid' and paid_at is not null),'final payment settles invoice');
update public.job_cards set status='completed',technician_notes='SYNTHETIC STAFF ONLY',description='SYNTHETIC PRIVATE DESCRIPTION' where id=:'job_id';
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',true);
select ci.check_true((select count(*) from public.job_cards)=0,'customer cannot read full internal job card rows');
select ci.check_true(exists(select 1 from public.my_service_history('10000000-0000-0000-0000-000000000001') where id=:'job_id' and description=''),'customer receives only safe completed history');
select ci.check_true((select count(*) from public.my_service_history('10000000-0000-0000-0000-000000000002'))=0,'history restricted to selected garage');
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',true);
select ci.check_true((select count(*) from public.my_service_history('10000000-0000-0000-0000-000000000001'))=0,'other customer cannot read completed history');
reset role;
rollback;
