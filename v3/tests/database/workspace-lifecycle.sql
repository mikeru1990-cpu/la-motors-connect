-- Disposable CI. All identities and garage records are synthetic and rolled back.
begin;
insert into auth.users(id,email) values
 ('26000000-0000-0000-0000-000000000001','multi-owner@example.invalid'),
 ('26000000-0000-0000-0000-000000000002','manager@example.invalid'),
 ('26000000-0000-0000-0000-000000000003','technician@example.invalid'),
 ('26000000-0000-0000-0000-000000000004','viewer@example.invalid'),
 ('26000000-0000-0000-0000-000000000005','customer@example.invalid');
insert into public.garages(id,slug,name,status)
values ('16000000-0000-0000-0000-000000000001','ci-lifecycle-a','Fictional A','active'),
 ('16000000-0000-0000-0000-000000000002','ci-lifecycle-b','Fictional B','active');
insert into public.garage_memberships(garage_id,user_id,role) values
 ('16000000-0000-0000-0000-000000000001','26000000-0000-0000-0000-000000000001','owner'),
 ('16000000-0000-0000-0000-000000000002','26000000-0000-0000-0000-000000000001','owner'),
 ('16000000-0000-0000-0000-000000000001','26000000-0000-0000-0000-000000000002','manager'),
 ('16000000-0000-0000-0000-000000000001','26000000-0000-0000-0000-000000000003','technician'),
 ('16000000-0000-0000-0000-000000000001','26000000-0000-0000-0000-000000000004','viewer');
insert into public.customers(garage_id,name,phone) values
 ('16000000-0000-0000-0000-000000000001','Synthetic A','07000000001'),
 ('16000000-0000-0000-0000-000000000002','Synthetic B','07000000002');
update public.garages set feature_flags='{"finance":false}'::jsonb where id='16000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','26000000-0000-0000-0000-000000000001',true);
select public.set_active_garage('16000000-0000-0000-0000-000000000001');
do $test$ begin
 if private.has_garage_permission('16000000-0000-0000-0000-000000000001','finance') then raise exception 'Disabled finance allowed';end if;
 if not private.has_garage_permission('16000000-0000-0000-0000-000000000002','finance') then raise exception 'Other garage entitlement affected';end if;
 if not public.is_staff() or public.active_garage_id() is distinct from '16000000-0000-0000-0000-000000000001'::uuid then raise exception 'Owner workspace selection incorrect';end if;
 if (select count(*) from public.customers)<>1 then raise exception 'Selected workspace must isolate customers';end if;
 if private.has_garage_permission('16000000-0000-0000-0000-000000000001','invented_permission') then raise exception 'Unknown permission unexpectedly allowed';end if;
 update public.garages set tagline='Synthetic updated tagline' where id='16000000-0000-0000-0000-000000000001';
 if not found then raise exception 'Owner cannot edit allowed business settings';end if;
 begin update public.garages set feature_flags='{"finance":true,"job_costing":true}'::jsonb where id='16000000-0000-0000-0000-000000000001';raise exception 'Owner changed commercial feature flags';exception when insufficient_privilege then null;end;
 begin update public.garages set plan='enterprise' where id='16000000-0000-0000-0000-000000000001';raise exception 'Owner changed contract plan';exception when insufficient_privilege then null;end;
 begin update public.garages set status='suspended' where id='16000000-0000-0000-0000-000000000001';raise exception 'Owner changed lifecycle';exception when insufficient_privilege then null;end;
 begin update public.garages set trial_ends_at=now()+interval '1 year' where id='16000000-0000-0000-0000-000000000001';raise exception 'Owner changed trial expiry';exception when insufficient_privilege then null;end;
end $test$;
select set_config('request.jwt.claim.sub','26000000-0000-0000-0000-000000000002',true);
do $test$ begin
 update public.garages set tagline='Synthetic manager update' where id='16000000-0000-0000-0000-000000000001';
 if not found then raise exception 'Manager cannot edit ordinary settings';end if;
 begin update public.garages set plan='starter' where id='16000000-0000-0000-0000-000000000001';raise exception 'Manager changed plan';exception when insufficient_privilege then null;end;
 begin perform public.set_active_garage('16000000-0000-0000-0000-000000000002');raise exception 'Manager switched to nonmember garage';exception when others then if sqlerrm not like '%do not belong%' then raise;end if;end;
end $test$;
select set_config('request.jwt.claim.sub','26000000-0000-0000-0000-000000000003',true);
do $test$ begin
 if not private.has_garage_permission('16000000-0000-0000-0000-000000000001','workshop') or private.has_garage_permission('16000000-0000-0000-0000-000000000001','finance') then raise exception 'Technician role mismatch';end if;
 update public.garages set tagline='Forbidden' where id='16000000-0000-0000-0000-000000000001';
 if found then raise exception 'Technician changed settings';end if;
end $test$;
select set_config('request.jwt.claim.sub','26000000-0000-0000-0000-000000000004',true);
do $test$ begin
 if not private.has_garage_permission('16000000-0000-0000-0000-000000000001','dashboard') or private.has_garage_permission('16000000-0000-0000-0000-000000000001','customers') then raise exception 'Viewer role mismatch';end if;
 if exists(select 1 from public.customers) then raise exception 'Viewer read CRM';end if;
end $test$;
select set_config('request.jwt.claim.sub','26000000-0000-0000-0000-000000000005',true);
do $test$ begin
 if public.is_staff() or exists(select 1 from public.customers) then raise exception 'Customer accessed staff data';end if;
 begin insert into public.garages(slug,name,status,plan,created_by) values('ci-published-trial','Bad trial','trial','premium',auth.uid());raise exception 'Self-service published trial';exception when insufficient_privilege then null;end;
 insert into public.garages(id,slug,name,status,plan,created_by,public_showroom,public_booking,customer_portal,vehicle_sourcing,part_exchange)
 values('16000000-0000-0000-0000-000000000003','ci-private-trial','Private test trial','trial','professional',auth.uid(),false,false,false,false,false);
 insert into public.garage_memberships(garage_id,user_id,role) values('16000000-0000-0000-0000-000000000003',auth.uid(),'owner');
 perform public.set_active_garage('16000000-0000-0000-0000-000000000003');
 update public.garages set tagline='Private trial branding' where id='16000000-0000-0000-0000-000000000003';
 if not found then raise exception 'Trial owner cannot edit branding';end if;
 begin update public.garages set public_showroom=true where id='16000000-0000-0000-0000-000000000003';raise exception 'Trial enabled public_showroom';exception when insufficient_privilege then null;end;
 begin update public.garages set public_booking=true where id='16000000-0000-0000-0000-000000000003';raise exception 'Trial enabled public_booking';exception when insufficient_privilege then null;end;
 begin update public.garages set customer_portal=true where id='16000000-0000-0000-0000-000000000003';raise exception 'Trial enabled customer_portal';exception when insufficient_privilege then null;end;
 begin update public.garages set vehicle_sourcing=true where id='16000000-0000-0000-0000-000000000003';raise exception 'Trial enabled vehicle_sourcing';exception when insufficient_privilege then null;end;
 begin update public.garages set part_exchange=true where id='16000000-0000-0000-0000-000000000003';raise exception 'Trial enabled part_exchange';exception when insufficient_privilege then null;end;
 begin update public.garages set status='active' where id='16000000-0000-0000-0000-000000000003';raise exception 'Self-service trial activated';exception when insufficient_privilege then null;end;
end $test$;
select set_config('request.jwt.claim.sub','26000000-0000-0000-0000-000000000001',true);
select public.set_active_garage('16000000-0000-0000-0000-000000000002');
reset role;
update public.garages set status='suspended' where id='16000000-0000-0000-0000-000000000002';
set local role authenticated;
do $test$ begin
 if public.active_garage_id() is not null or public.is_staff() then raise exception 'Suspended preference silently switched or allowed access';end if;
 if private.has_garage_permission('16000000-0000-0000-0000-000000000002','finance') or exists(select 1 from public.customers) then raise exception 'Suspended garage still accessible';end if;
 begin perform public.set_active_garage('16000000-0000-0000-0000-000000000002');raise exception 'Suspended switch succeeded';exception when others then if sqlerrm not like '%do not belong%' then raise;end if;end;
end $test$;
select public.set_active_garage('16000000-0000-0000-0000-000000000001');
reset role;
update public.garages set status='active' where id='16000000-0000-0000-0000-000000000002';
update public.garage_memberships set active=false where garage_id='16000000-0000-0000-0000-000000000001' and user_id='26000000-0000-0000-0000-000000000001';
set local role authenticated;
do $test$ begin
 if public.active_garage_id() is not null or exists(select 1 from public.customers) then raise exception 'Revoked selection silently redirected';end if;
end $test$;
select public.set_active_garage('16000000-0000-0000-0000-000000000002');
do $test$ begin
 if public.active_garage_id() is distinct from '16000000-0000-0000-0000-000000000002'::uuid or (select count(*) from public.customers)<>1 then raise exception 'Explicit authorised recovery failed';end if;
end $test$;
reset role;
rollback;
