-- Build 340: unpublished trial shells and lifecycle review queue.
-- No live tenant activation/suspension is performed by these functions.
begin;
create table private.platform_garage_changes(
 id uuid primary key,
 garage_id uuid not null references public.garages(id),
 actor uuid not null references auth.users(id),
 action text not null check(action in ('create_trial','activate','suspend','reactivate')),
 status text not null check(status in ('recorded','pending','withdrawn')),
 reason text not null check(length(trim(reason)) between 5 and 500),
 created_at timestamptz not null default clock_timestamp(),
 withdrawn_at timestamptz,
 withdrawn_by uuid references auth.users(id),
 check ((status='withdrawn')=(withdrawn_at is not null and withdrawn_by is not null)),
 check ((action='create_trial' and status='recorded') or (action<>'create_trial' and status in ('pending','withdrawn')))
);
create unique index platform_one_pending_change on private.platform_garage_changes(garage_id) where status='pending';
alter table private.platform_garage_changes enable row level security;
revoke all on private.platform_garage_changes from public,anon,authenticated;
create function private.require_platform_owner() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Platform owner and MFA required' using errcode='42501';end if;
 perform 1 from private.platform_operators where user_id=auth.uid() and active and role='platform_owner' for share;
 if not found then raise exception 'Platform owner and MFA required' using errcode='42501';end if;
end $$;
revoke all on function private.require_platform_owner() from public,anon,authenticated;
create function private.create_platform_trial(request_id uuid,garage_name text,garage_slug text,reason_text text) returns uuid language plpgsql security definer set search_path='' as $$
declare n text:=trim(coalesce(garage_name,'')); s text:=lower(trim(coalesce(garage_slug,''))); r text:=trim(coalesce(reason_text,'')); old private.platform_garage_changes%rowtype; g public.garages%rowtype; gid uuid;
begin
 perform private.require_platform_owner();
 if request_id is null or length(n) not between 3 and 100 or length(s) not between 3 and 50 or s!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(r) not between 5 and 500 then raise exception 'Invalid garage name, slug or reason';end if;
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
 select * into old from private.platform_garage_changes where id=request_id;
 if found then
  select * into g from public.garages where id=old.garage_id;
  if old.actor=auth.uid() and old.action='create_trial' and old.reason=r and g.name=n and g.slug=s then return g.id;end if;
  raise exception 'Request identifier already used';
 end if;
 -- No creator membership, invitations, published services, billing or public features.
 insert into public.garages(name,slug,status,plan,created_by,public_booking,public_showroom,customer_portal,vehicle_sourcing,part_exchange,feature_flags,trial_ends_at)
 values(n,s,'trial','starter',null,false,false,false,false,false,'{}'::jsonb,null) returning id into gid;
 insert into private.platform_garage_changes(id,garage_id,actor,action,status,reason) values(request_id,gid,auth.uid(),'create_trial','recorded',r);
 return gid;
end $$;
create function private.request_platform_lifecycle(request_id uuid,target_garage uuid,requested_action text,expected_status text,reason_text text) returns uuid language plpgsql security definer set search_path='' as $$
declare r text:=trim(coalesce(reason_text,'')); g public.garages%rowtype; old private.platform_garage_changes%rowtype;
begin
 perform private.require_platform_owner();
 if request_id is null or target_garage is null or requested_action is null or requested_action not in ('activate','suspend','reactivate') or expected_status is null or length(r) not between 5 and 500 then raise exception 'Invalid lifecycle request';end if;
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
 select * into old from private.platform_garage_changes where id=request_id;
 if found then
  if old.actor=auth.uid() and old.garage_id=target_garage and old.action=requested_action and old.reason=r then return old.id;end if;
  raise exception 'Request identifier already used';
 end if;
 select * into g from public.garages where id=target_garage for update;
 if not found or g.status is distinct from expected_status then raise exception 'Garage status changed; refresh before requesting';end if;
 if not ((requested_action='activate' and g.status='trial') or (requested_action='suspend' and g.status='active') or (requested_action='reactivate' and g.status='suspended')) then raise exception 'Invalid lifecycle transition';end if;
 if exists(select 1 from private.platform_garage_changes where garage_id=g.id and status='pending') then raise exception 'A lifecycle request is already pending';end if;
 insert into private.platform_garage_changes(id,garage_id,actor,action,status,reason) values(request_id,g.id,auth.uid(),requested_action,'pending',r);
 return request_id;
end $$;
create function private.withdraw_platform_lifecycle(target_request uuid) returns uuid language plpgsql security definer set search_path='' as $$
begin
 perform private.require_platform_owner();
 update private.platform_garage_changes set status='withdrawn',withdrawn_at=clock_timestamp(),withdrawn_by=auth.uid() where id=target_request and status='pending';
 if not found then raise exception 'Pending request not found';end if;
 return target_request;
end $$;
create function private.read_platform_changes()
returns table(id uuid,garage_id uuid,action text,status text,reason text,created_at timestamptz,withdrawn_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 perform private.require_platform_owner();
 return query select c.id,c.garage_id,c.action,c.status,c.reason,c.created_at,c.withdrawn_at from private.platform_garage_changes c order by c.created_at desc,c.id limit 250;
end $$;
create function public.platform_create_trial(request_id uuid,garage_name text,garage_slug text,reason_text text) returns uuid language sql security invoker set search_path='' as $$ select private.create_platform_trial(request_id,garage_name,garage_slug,reason_text) $$;
create function public.platform_request_lifecycle(request_id uuid,target_garage uuid,requested_action text,expected_status text,reason_text text) returns uuid language sql security invoker set search_path='' as $$ select private.request_platform_lifecycle(request_id,target_garage,requested_action,expected_status,reason_text) $$;
create function public.platform_withdraw_lifecycle(target_request uuid) returns uuid language sql security invoker set search_path='' as $$ select private.withdraw_platform_lifecycle(target_request) $$;
create function public.platform_changes()
returns table(id uuid,garage_id uuid,action text,status text,reason text,created_at timestamptz,withdrawn_at timestamptz)
language sql security invoker set search_path='' as $$ select * from private.read_platform_changes() $$;
revoke all on function private.create_platform_trial(uuid,text,text,text),private.request_platform_lifecycle(uuid,uuid,text,text,text),private.withdraw_platform_lifecycle(uuid),private.read_platform_changes(),public.platform_create_trial(uuid,text,text,text),public.platform_request_lifecycle(uuid,uuid,text,text,text),public.platform_withdraw_lifecycle(uuid),public.platform_changes() from public,anon,authenticated;
grant execute on function private.create_platform_trial(uuid,text,text,text),private.request_platform_lifecycle(uuid,uuid,text,text,text),private.withdraw_platform_lifecycle(uuid),private.read_platform_changes(),public.platform_create_trial(uuid,text,text,text),public.platform_request_lifecycle(uuid,uuid,text,text,text),public.platform_withdraw_lifecycle(uuid),public.platform_changes() to authenticated;
commit;
