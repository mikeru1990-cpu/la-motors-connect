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
insert into auth.users(id,email) values('29000000-0000-0000-0000-000000000021','owner@example.invalid'),('29000000-0000-0000-0000-000000000022','support@example.invalid');
insert into private.platform_operators(user_id,role) values('29000000-0000-0000-0000-000000000021','platform_owner'),('29000000-0000-0000-0000-000000000022','platform_support');
select feature_flags as original_flags from public.garages where slug='la-motors-stroud' \gset
\set features '{"workshop":true,"showroom":true,"sales":true,"finance":true,"job_costing":true,"parts":true,"purchasing":true,"follow_up":true,"performance":true}'
set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
select set_config('request.jwt.claim.sub','29000000-0000-0000-0000-000000000022',true);
select ci.expect_error(format('select public.platform_propose_subscription(%L,%L,%L,%L,9900,5,%L,%L)','39000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000001','premium','professional',:'features','Example review'),'Platform owner','support cannot propose terms');
select set_config('request.jwt.claim.sub','29000000-0000-0000-0000-000000000021',true);
select ci.expect_error(format('select public.platform_propose_subscription(%L,%L,%L,%L,9900,5,%L,%L)','39000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000001','premium','professional','{}','Example review'),'Invalid feature','incomplete features blocked');
select public.platform_propose_subscription('39000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000001','premium','professional',9900,5,:'features','Example review') as proposal \gset
select ci.check_true(public.platform_propose_subscription('39000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000001','premium','professional',9900,5,:'features','Example review')=:'proposal'::uuid,'same request retries safely');
select ci.check_true(exists(select 1 from public.platform_subscriptions() where id=:'proposal' and monthly_pence=9900 and seat_limit=5 and status='pending'),'proposal visible to owner');
select public.platform_withdraw_subscription(:'proposal');
select ci.check_true(exists(select 1 from public.platform_subscriptions() where id=:'proposal' and status='withdrawn'),'withdrawal recorded');
reset role;
select ci.check_true(exists(select 1 from public.garages where slug='la-motors-stroud' and plan='premium' and feature_flags=:'original_flags'::jsonb),'proposal does not alter tenant');
rollback;
