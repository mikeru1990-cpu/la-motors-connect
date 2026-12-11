-- Build 341: proposed commercial terms only, no billing or entitlement enforcement.
begin;
create table private.platform_subscription_proposals(
 id uuid primary key,
 garage_id uuid not null references public.garages(id),
 actor uuid not null references auth.users(id),
 expected_plan text not null,
 proposed_plan text not null check(proposed_plan in ('starter','professional','premium','enterprise')),
 monthly_pence bigint check(monthly_pence between 0 and 10000000),
 seat_limit integer check(seat_limit between 1 and 10000),
 features jsonb not null,
 reason text not null check(length(trim(reason)) between 5 and 500),
 status text not null default 'pending' check(status in ('pending','withdrawn')),
 created_at timestamptz not null default clock_timestamp(),
 withdrawn_at timestamptz,
 withdrawn_by uuid references auth.users(id),
 check((status='withdrawn')=(withdrawn_at is not null and withdrawn_by is not null))
);
create unique index platform_one_pending_subscription on private.platform_subscription_proposals(garage_id) where status='pending';
alter table private.platform_subscription_proposals enable row level security;
revoke all on private.platform_subscription_proposals from public,anon,authenticated;
create function private.propose_platform_subscription(request_id uuid,target_garage uuid,expected_plan text,proposed_plan text,monthly_pence bigint,seat_limit integer,features jsonb,reason_text text)
returns uuid language plpgsql security definer set search_path='' as $$
declare g public.garages%rowtype; previous private.platform_subscription_proposals%rowtype; r text:=trim(coalesce(reason_text,''));
begin
 perform private.require_platform_owner();
 if request_id is null or target_garage is null or proposed_plan is null or proposed_plan not in ('starter','professional','premium','enterprise') or expected_plan is null or length(r) not between 5 and 500 or (monthly_pence is not null and monthly_pence not between 0 and 10000000) or (seat_limit is not null and seat_limit not between 1 and 10000) then raise exception 'Invalid subscription proposal';end if;
 if jsonb_typeof(features) is distinct from 'object' then raise exception 'Explicit feature object required';end if;
 if (select count(*) from jsonb_each(features))<>9 or exists(select 1 from jsonb_each(features) f where f.key not in ('workshop','showroom','sales','finance','job_costing','parts','purchasing','follow_up','performance') or jsonb_typeof(f.value)<>'boolean') then raise exception 'Invalid feature configuration';end if;
 if ((features->>'job_costing')::boolean and not ((features->>'workshop')::boolean and (features->>'finance')::boolean)) or ((features->>'purchasing')::boolean and not (features->>'parts')::boolean) then raise exception 'Feature dependencies not satisfied';end if;
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
 select * into previous from private.platform_subscription_proposals p where p.id=request_id;
 if found then
  if previous.actor=auth.uid() and previous.garage_id=target_garage and previous.expected_plan=expected_plan and previous.proposed_plan=proposed_plan and previous.monthly_pence is not distinct from monthly_pence and previous.seat_limit is not distinct from seat_limit and previous.features=features and previous.reason=r then return previous.id;end if;
  raise exception 'Request identifier already used';
 end if;
 select * into g from public.garages where id=target_garage for update;
 if not found or g.plan is distinct from expected_plan or g.status='cancelled' then raise exception 'Garage plan unavailable or changed; refresh';end if;
 if exists(select 1 from private.platform_subscription_proposals p where p.garage_id=target_garage and p.status='pending') then raise exception 'A subscription proposal is already pending';end if;
 insert into private.platform_subscription_proposals(id,garage_id,actor,expected_plan,proposed_plan,monthly_pence,seat_limit,features,reason) values(request_id,target_garage,auth.uid(),expected_plan,proposed_plan,monthly_pence,seat_limit,features,r);
 return request_id;
end $$;
create function private.read_platform_subscriptions() returns setof private.platform_subscription_proposals language plpgsql security definer set search_path='' as $$
begin perform private.require_platform_owner();return query select p.* from private.platform_subscription_proposals p order by (p.status='pending') desc,p.created_at desc,p.id limit 250;end $$;
create function private.withdraw_platform_subscription(target_request uuid) returns uuid language plpgsql security definer set search_path='' as $$
begin perform private.require_platform_owner();update private.platform_subscription_proposals set status='withdrawn',withdrawn_at=clock_timestamp(),withdrawn_by=auth.uid() where id=target_request and status='pending';if not found then raise exception 'Pending proposal not found';end if;return target_request;end $$;
create function public.platform_propose_subscription(request_id uuid,target_garage uuid,expected_plan text,proposed_plan text,monthly_pence bigint,seat_limit integer,features jsonb,reason_text text) returns uuid language sql security invoker set search_path='' as $$ select private.propose_platform_subscription(request_id,target_garage,expected_plan,proposed_plan,monthly_pence,seat_limit,features,reason_text) $$;
create function public.platform_subscriptions() returns table(id uuid,garage_id uuid,expected_plan text,proposed_plan text,monthly_pence bigint,seat_limit integer,features jsonb,reason text,status text,created_at timestamptz,withdrawn_at timestamptz) language sql security invoker set search_path='' as $$ select p.id,p.garage_id,p.expected_plan,p.proposed_plan,p.monthly_pence,p.seat_limit,p.features,p.reason,p.status,p.created_at,p.withdrawn_at from private.read_platform_subscriptions() p $$;
create function public.platform_withdraw_subscription(target_request uuid) returns uuid language sql security invoker set search_path='' as $$ select private.withdraw_platform_subscription(target_request) $$;
revoke all on function private.propose_platform_subscription(uuid,uuid,text,text,bigint,integer,jsonb,text),private.read_platform_subscriptions(),private.withdraw_platform_subscription(uuid),public.platform_propose_subscription(uuid,uuid,text,text,bigint,integer,jsonb,text),public.platform_subscriptions(),public.platform_withdraw_subscription(uuid) from public,anon,authenticated;
grant execute on function private.propose_platform_subscription(uuid,uuid,text,text,bigint,integer,jsonb,text),private.read_platform_subscriptions(),private.withdraw_platform_subscription(uuid),public.platform_propose_subscription(uuid,uuid,text,text,bigint,integer,jsonb,text),public.platform_subscriptions(),public.platform_withdraw_subscription(uuid) to authenticated;
commit;
