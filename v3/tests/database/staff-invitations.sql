begin;
insert into auth.users(id,email,email_confirmed_at) values
('27000000-0000-0000-0000-000000000001','owner@example.invalid',now()),
('27000000-0000-0000-0000-000000000002','invitee@example.invalid',now()),
('27000000-0000-0000-0000-000000000003','other@example.invalid',now()),
('27000000-0000-0000-0000-000000000004','unverified@example.invalid',null);
insert into public.garages(id,slug,name,status) values('17000000-0000-0000-0000-000000000001','ci-invite','Fictional invite garage','active');
insert into public.garage_memberships(garage_id,user_id,role) values('17000000-0000-0000-0000-000000000001','27000000-0000-0000-0000-000000000001','owner');
insert into public.garage_invites(garage_id,email,role,token,status,expires_at,invited_by)
select '17000000-0000-0000-0000-000000000001',email,'technician',token::uuid,status,expiry,'27000000-0000-0000-0000-000000000001' from (values
('invitee@example.invalid','37000000-0000-0000-0000-000000000001','pending',now()+interval '1 day'),
('invitee@example.invalid','37000000-0000-0000-0000-000000000002','revoked',now()+interval '1 day'),
('invitee@example.invalid','37000000-0000-0000-0000-000000000003','pending',now()-interval '1 day'),
('unverified@example.invalid','37000000-0000-0000-0000-000000000004','pending',now()+interval '1 day')) v(email,token,status,expiry);
set local role authenticated;
select set_config('request.jwt.claim.sub','27000000-0000-0000-0000-000000000003',true);
do $$begin
 begin perform public.accept_garage_invite('37000000-0000-0000-0000-000000000001');raise exception 'Wrong email accepted';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','27000000-0000-0000-0000-000000000004',true);
do $$begin
 begin perform public.accept_garage_invite('37000000-0000-0000-0000-000000000004');raise exception 'Unverified accepted';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','27000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"email":"invitee@example.invalid"}',true);
do $$begin
 begin perform public.accept_garage_invite('37000000-0000-0000-0000-000000000002');raise exception 'Revoked accepted';exception when insufficient_privilege then null;end;
 begin perform public.accept_garage_invite('37000000-0000-0000-0000-000000000003');raise exception 'Expired accepted';exception when insufficient_privilege then null;end;
 if public.accept_garage_invite('37000000-0000-0000-0000-000000000001') is distinct from '17000000-0000-0000-0000-000000000001'::uuid then raise exception 'Valid invite failed';end if;
 begin perform public.accept_garage_invite('37000000-0000-0000-0000-000000000001');raise exception 'Replay accepted';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$begin
 if (select count(*) from public.garage_memberships where garage_id='17000000-0000-0000-0000-000000000001' and user_id='27000000-0000-0000-0000-000000000002' and role='technician' and active)<>1 then raise exception 'Membership missing';end if;
 if not exists(select 1 from public.garage_invites where token='37000000-0000-0000-0000-000000000001' and status='accepted' and accepted_by='27000000-0000-0000-0000-000000000002') then raise exception 'Invite not closed';end if;
end$$;
do $audit$begin
 if not exists(select 1 from public.garage_security_events where garage_id='17000000-0000-0000-0000-000000000001' and event_type='invite_changed' and new_state->>'status'='accepted' and actor_id='27000000-0000-0000-0000-000000000002') then raise exception 'Missing invitation acceptance audit';end if;
end$audit$;
set local role authenticated;
do $audit$begin
 if exists(select 1 from public.garage_security_events) then raise exception 'Technician read security history';end if;
 begin delete from public.garage_security_events;raise exception 'Audit deletion permitted';exception when insufficient_privilege then null;end;
end$audit$;
reset role;
rollback;
