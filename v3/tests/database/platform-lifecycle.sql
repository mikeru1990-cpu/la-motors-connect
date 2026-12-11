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
insert into auth.users(id,email) values('29000000-0000-0000-0000-000000000011','owner@example.invalid'),('29000000-0000-0000-0000-000000000012','support@example.invalid');
insert into private.platform_operators(user_id,role) values('29000000-0000-0000-0000-000000000011','platform_owner'),('29000000-0000-0000-0000-000000000012','platform_support');
set local role authenticated;
select set_config('request.jwt.claim.sub','29000000-0000-0000-0000-000000000012',true);
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$ begin
 begin perform public.platform_create_trial('39000000-0000-0000-0000-000000000001','New Garage','ci-new-garage','Test onboarding');raise exception 'Unexpected support write';exception when insufficient_privilege then null;end;
 begin perform * from public.platform_changes();raise exception 'Unexpected support queue access';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','29000000-0000-0000-0000-000000000011',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
do $$ begin
 begin perform public.platform_create_trial('39000000-0000-0000-0000-000000000001','New Garage','ci-new-garage','Test onboarding');raise exception 'Unexpected no-MFA write';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
select public.platform_create_trial('39000000-0000-0000-0000-000000000001','New Garage','ci-new-garage','Test onboarding') as new_garage \gset
select ci.check_true(public.platform_create_trial('39000000-0000-0000-0000-000000000001','New Garage','ci-new-garage','Test onboarding')=:'new_garage'::uuid,'trial retry returns same garage');
select ci.expect_error($q$select public.platform_create_trial('39000000-0000-0000-0000-000000000002','Duplicate','ci-new-garage','Test duplicate')$q$,'duplicate key','duplicate slug rejected');
select public.platform_request_lifecycle('39000000-0000-0000-0000-000000000003',:'new_garage','activate','trial','Verify onboarding checklist');
select ci.expect_error(format('select public.platform_request_lifecycle(%L,%L,%L,%L,%L)','39000000-0000-0000-0000-000000000004',:'new_garage','activate','trial','Duplicate activation'),'already pending','one pending change per garage');
select ci.check_true((select count(*) from public.platform_changes())=2,'creation and activation review recorded');
select public.platform_withdraw_lifecycle('39000000-0000-0000-0000-000000000003');
select ci.check_true(exists(select 1 from public.platform_changes() where action='activate' and status='withdrawn' and withdrawn_at is not null),'withdrawal retained');
select public.platform_request_lifecycle('39000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','suspend','active','Review test suspension');
reset role;
select ci.check_true(exists(select 1 from public.garages where id=:'new_garage' and status='trial' and created_by is null and not public_booking and not public_showroom and not customer_portal and not vehicle_sourcing and not part_exchange),'new trial unpublished');
select ci.check_true(not exists(select 1 from public.garage_memberships where garage_id=:'new_garage'),'no owner or operator membership silently created');
select ci.check_true(exists(select 1 from public.garages where slug='la-motors-stroud' and status='active'),'suspension request does not suspend live tenant');
rollback;
