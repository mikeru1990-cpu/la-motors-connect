-- Disposable CI only. No production accounts.
begin;
insert into auth.users(id,email) values
 ('29000000-0000-0000-0000-000000000001','platform@example.invalid'),
 ('29000000-0000-0000-0000-000000000002','ordinary@example.invalid');
insert into private.platform_operators(user_id,role) values('29000000-0000-0000-0000-000000000001','platform_owner');
insert into public.garages(id,slug,name,status,plan) values('19000000-0000-0000-0000-000000000002','ci-platform-two','Fictional second garage','suspended','starter');
set local role authenticated;
select set_config('request.jwt.claim.sub','29000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$ begin
 begin perform * from public.platform_directory();raise exception 'Unexpected ordinary access';exception when insufficient_privilege then null;end;
 begin insert into private.platform_operators(user_id,role) values(auth.uid(),'platform_owner');raise exception 'Unexpected self grant';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','29000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
do $$ begin
 begin perform * from public.platform_directory();raise exception 'Unexpected no-MFA access';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$ begin
 if (select count(*) from public.platform_directory())<>2 then raise exception 'Directory must include suspended garage';end if;
 if exists(select 1 from public.garage_memberships where user_id=auth.uid()) then raise exception 'Platform role must not create tenant membership';end if;
 begin perform * from private.platform_access_audit;raise exception 'Unexpected raw audit access';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from private.platform_access_audit where actor='29000000-0000-0000-0000-000000000001' and event='directory_read')<>1 then raise exception 'Directory access audit missing';end if;
end $$;
update private.platform_operators set active=false where user_id='29000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$ begin
 begin perform * from public.platform_directory();raise exception 'Unexpected revoked operator access';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform * from public.platform_directory();raise exception 'Unexpected anonymous access';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
