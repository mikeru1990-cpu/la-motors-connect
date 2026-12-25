-- Build 346: candidate for isolated validation only. Not a production migration.
begin;
-- Existing private security-definer lookups are necessary to avoid recursive RLS.
create or replace function private.garage_role(target_garage uuid)
returns text language sql stable security definer set search_path='' as $body$
 select gm.role from public.garage_memberships gm join public.garages g on g.id=gm.garage_id
 where gm.garage_id=target_garage and gm.user_id=(select auth.uid()) and gm.active
 and g.status in ('active','trial') limit 1
$body$;
create or replace function private.is_garage_member(target_garage uuid)
returns boolean language sql stable security definer set search_path='' as $body$
 select private.garage_role(target_garage) is not null
$body$;
create or replace function private.is_garage_manager(target_garage uuid)
returns boolean language sql stable security definer set search_path='' as $body$
 select coalesce(private.garage_role(target_garage) in ('owner','manager'),false)
$body$;
create or replace function private.active_garage_id()
returns uuid language sql stable security definer set search_path='' as $body$
 select case
 when exists(select 1 from public.garage_user_preferences p where p.user_id=(select auth.uid()) and p.active_garage_id is not null)
 then (select p.active_garage_id from public.garage_user_preferences p where p.user_id=(select auth.uid()) and private.is_garage_member(p.active_garage_id))
 else (select gm.garage_id from public.garage_memberships gm join public.garages g on g.id=gm.garage_id
       where gm.user_id=(select auth.uid()) and gm.active and g.status in ('active','trial')
       order by gm.created_at,gm.garage_id limit 1)
 end
$body$;
create or replace function private.has_garage_permission(target_garage uuid, permission_name text)
returns boolean language sql stable security definer set search_path='' as $body$
 select coalesce(case private.garage_role(target_garage)
 when 'owner' then permission_name = any(array['dashboard','workshop','customers','sales','stock','finance','parts','purchasing','follow_up','performance','settings','team'])
 when 'manager' then permission_name = any(array['dashboard','workshop','customers','sales','stock','finance','parts','purchasing','follow_up','performance','settings','team'])
 when 'service_advisor' then permission_name = any(array['dashboard','workshop','customers','finance','parts','purchasing','follow_up'])
 when 'technician' then permission_name = any(array['dashboard','workshop','customers','parts'])
 when 'sales' then permission_name = any(array['dashboard','customers','sales','stock','follow_up'])
 when 'staff' then permission_name = any(array['dashboard','workshop','customers','parts','follow_up'])
 when 'viewer' then permission_name = 'dashboard'
 else false end,false) and coalesce((select case when jsonb_typeof(g.feature_flags->permission_name)='boolean' then (g.feature_flags->>permission_name)::boolean else true end from public.garages g where g.id=target_garage),false)
$body$;
create or replace function public.is_staff()
returns boolean language sql stable security invoker set search_path='' as $body$
 select case when (select auth.uid()) is null then false else private.active_garage_id() is not null end
$body$;
-- Settings remain editable by authorised managers; contract fields are not browser-writable.
revoke update on public.garages from public,anon,authenticated;
grant update (name,legal_name,tagline,phone,email,address_line_1,address_line_2,town,postcode,country,
 website,facebook_url,logo_url,primary_color,accent_color,timezone,currency,public_showroom,
 public_booking,customer_portal,vehicle_sourcing,part_exchange,feature_flags) on public.garages to authenticated;
drop policy if exists "authenticated create trial garage" on public.garages;
create policy "authenticated create trial garage" on public.garages for insert to authenticated
with check (created_by=(select auth.uid()) and status='trial' and plan in ('professional','premium')
 and not public_showroom and not public_booking and not customer_portal and not vehicle_sourcing and not part_exchange);
-- Defense in depth if inherited or old column grants still exist.
create or replace function private.protect_garage_contract()
returns trigger language plpgsql security invoker set search_path='' as $body$
begin
 if current_user in ('anon','authenticated') and
 (new.id is distinct from old.id or new.created_by is distinct from old.created_by
  or new.slug is distinct from old.slug or new.status is distinct from old.status
  or new.plan is distinct from old.plan or new.trial_ends_at is distinct from old.trial_ends_at
  or new.feature_flags is distinct from old.feature_flags)
 then raise insufficient_privilege using message='Commercial lifecycle changes require platform review'; end if;
 if current_user in ('anon','authenticated') and old.status='trial' and
 ((new.public_showroom and not old.public_showroom) or (new.public_booking and not old.public_booking)
 or (new.customer_portal and not old.customer_portal) or (new.vehicle_sourcing and not old.vehicle_sourcing)
 or (new.part_exchange and not old.part_exchange))
 then raise insufficient_privilege using message='Public activation requires platform review'; end if;
 return new;
end
$body$;
revoke all on function private.protect_garage_contract() from public,anon,authenticated;
drop trigger if exists protect_garage_contract on public.garages;
create trigger protect_garage_contract before update on public.garages
for each row execute function private.protect_garage_contract();

-- Build 348: restrict direct staff management; preserve existing invitee acceptance flow.
drop policy if exists "managers insert memberships" on public.garage_memberships;
drop policy if exists "managers delete memberships" on public.garage_memberships;
drop policy if exists "managers update memberships" on public.garage_memberships;
create policy "managers update memberships" on public.garage_memberships for update to authenticated
using (garage_id=private.active_garage_id() and role<>'owner' and
 (private.garage_role(garage_id)='owner' or (private.garage_role(garage_id)='manager' and role<>'manager')))
with check (garage_id=private.active_garage_id() and role<>'owner' and
 (private.garage_role(garage_id)='owner' or (private.garage_role(garage_id)='manager' and role<>'manager')));
revoke update on public.garage_memberships from public,anon,authenticated;
grant update(role,active,display_name,job_title) on public.garage_memberships to authenticated;
revoke delete on public.garage_memberships from public,anon,authenticated;
drop policy if exists "managers manage garage invites" on public.garage_invites;
create policy "managers read garage invites" on public.garage_invites for select to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));
create policy "managers create garage invites" on public.garage_invites for insert to authenticated
with check (garage_id=private.active_garage_id() and invited_by=(select auth.uid()) and status='pending'
 and expires_at>now() and role<>'owner' and
 (private.garage_role(garage_id)='owner' or (private.garage_role(garage_id)='manager' and role<>'manager')));
create policy "managers revoke garage invites" on public.garage_invites for update to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id) and status='pending')
with check (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id) and status='revoked');
revoke update on public.garage_invites from public,anon,authenticated;
grant update(status,accepted_by,accepted_at) on public.garage_invites to authenticated;
revoke delete on public.garage_invites from public,anon,authenticated;


-- Build 349: atomic, verified-email invitation acceptance.
drop policy if exists "invitee joins garage" on public.garage_memberships;
drop policy if exists "invitee accept own invite" on public.garage_invites;
create or replace function public.accept_garage_invite(target_token uuid)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare i public.garage_invites%rowtype; u auth.users%rowtype;
begin
 select * into u from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if not found then raise insufficient_privilege using message='Verified account required'; end if;
 select * into i from public.garage_invites where token=target_token for update;
 if not found or i.status<>'pending' or i.expires_at<=now() or lower(i.email) is distinct from lower(u.email)
 or i.role='owner' or not exists(select 1 from public.garages where id=i.garage_id and status in ('active','trial'))
 then raise insufficient_privilege using message='Invitation unavailable'; end if;
 if not (private.garage_role(i.garage_id) is null) or exists(select 1 from public.garage_memberships where garage_id=i.garage_id and user_id=u.id)
 then raise insufficient_privilege using message='Existing membership requires manager review'; end if;
 if not exists(select 1 from public.garage_memberships where garage_id=i.garage_id and user_id=i.invited_by and active and (role='owner' or (role='manager' and i.role<>'manager')))
 then raise insufficient_privilege using message='Invitation issuer no longer authorised'; end if;
 insert into public.garage_memberships(garage_id,user_id,email,display_name,role,active)
 values(i.garage_id,u.id,u.email,split_part(u.email,'@',1),i.role,true);
 update public.garage_invites set status='accepted',accepted_by=u.id,accepted_at=now() where id=i.id;
 return i.garage_id;
end
$fn$;
-- Existing trigger permits only matching invitee acceptance; verified email is checked above.
revoke all on function public.accept_garage_invite(uuid) from public,anon;
grant execute on function public.accept_garage_invite(uuid) to authenticated;


-- Build 354: append-only tenant security history, excluding invitation secrets.
create table if not exists public.garage_security_events (
 id uuid primary key default gen_random_uuid(),
 garage_id uuid not null references public.garages(id),
 actor_id uuid,
 subject_id uuid not null,
 event_type text not null check(event_type in ('membership_created','membership_changed','invite_created','invite_changed')),
 previous_state jsonb,
 new_state jsonb not null,
 occurred_at timestamptz not null default now()
);
create index if not exists garage_security_events_recent on public.garage_security_events(garage_id,occurred_at desc);
alter table public.garage_security_events enable row level security;
revoke all on public.garage_security_events from public,anon,authenticated;
grant select on public.garage_security_events to authenticated;
drop policy if exists "managers read security history" on public.garage_security_events;
create policy "managers read security history" on public.garage_security_events for select to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));
create or replace function private.record_garage_security_event()
returns trigger language plpgsql security definer set search_path='' as $fn$
declare before_state jsonb; after_state jsonb; kind text;
begin
 if tg_table_name='garage_memberships' then
   after_state=jsonb_build_object('role',new.role,'active',new.active);
   if tg_op='UPDATE' then before_state=jsonb_build_object('role',old.role,'active',old.active);end if;
   kind=case when tg_op='INSERT' then 'membership_created' else 'membership_changed' end;
 else
   after_state=jsonb_build_object('role',new.role,'status',new.status);
   if tg_op='UPDATE' then before_state=jsonb_build_object('role',old.role,'status',old.status);end if;
   kind=case when tg_op='INSERT' then 'invite_created' else 'invite_changed' end;
 end if;
 if before_state is distinct from after_state then
   insert into public.garage_security_events(garage_id,actor_id,subject_id,event_type,previous_state,new_state)
   values(new.garage_id,auth.uid(),new.id,kind,before_state,after_state);
 end if;
 return new;
end
$fn$;
revoke all on function private.record_garage_security_event() from public,anon,authenticated;
drop trigger if exists record_security_membership on public.garage_memberships;
create trigger record_security_membership after insert or update on public.garage_memberships for each row execute function private.record_garage_security_event();
drop trigger if exists record_security_invite on public.garage_invites;
create trigger record_security_invite after insert or update on public.garage_invites for each row execute function private.record_garage_security_event();


-- Build 363: read-only commercial readiness review; no activation or billing.
create or replace function private.review_trial_activation(target_garage uuid)
returns jsonb language plpgsql security definer set search_path='' as $review$
declare g public.garages%rowtype; owner_ready boolean; subscription_ready boolean; lifecycle_ready boolean;
begin
 perform private.require_platform_owner();
 select * into g from public.garages where id=target_garage;
 if not found then raise exception 'Garage unavailable';end if;
 select exists(select 1 from public.garage_memberships m join auth.users u on u.id=m.user_id where m.garage_id=g.id and m.role='owner' and m.active and u.email_confirmed_at is not null) into owner_ready;
 select exists(select 1 from private.platform_subscription_proposals p where p.garage_id=g.id and p.status='pending' and p.expected_plan=g.plan) into subscription_ready;
 select exists(select 1 from private.platform_garage_changes c where c.garage_id=g.id and c.status='pending' and c.action='activate') into lifecycle_ready;
 return jsonb_build_object('garage_id',g.id,'trial',g.status='trial','verified_owner',owner_ready,'subscription_proposal',subscription_ready,'activation_request',lifecycle_ready,'public_features_disabled',not(g.public_booking or g.public_showroom or g.customer_portal or g.vehicle_sourcing or g.part_exchange),'activation_performed',false);
end
$review$;
create or replace function public.platform_review_trial_activation(target_garage uuid)
returns jsonb language sql security invoker set search_path='' as $review$
 select private.review_trial_activation(target_garage)
$review$;
revoke all on function private.review_trial_activation(uuid),public.platform_review_trial_activation(uuid) from public,anon,authenticated;
grant execute on function private.review_trial_activation(uuid),public.platform_review_trial_activation(uuid) to authenticated;

commit;
