-- Build 318 review candidate. Requires verified foundation and vehicle-health-checks.sql.
-- Staff explicitly publish customer-facing text; private inspection notes and photos are not exposed.
begin;

create or replace function private.valid_repair_lines(lines jsonb)
returns boolean language plpgsql immutable security invoker set search_path=''
as $$
declare line jsonb; amount numeric;
begin
 if lines is null or jsonb_typeof(lines)<>'array' then return false; end if;
 if jsonb_array_length(lines) not between 1 and 20 then return false; end if;
 for line in select value from jsonb_array_elements(lines) loop
  if jsonb_typeof(line)<>'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(line))<>2 or
     jsonb_typeof(line->'description') is distinct from 'string' or
     jsonb_typeof(line->'amount_pence') is distinct from 'number' then return false; end if;
  if length(trim(line->>'description')) not between 1 and 240 then return false; end if;
  amount := (line->>'amount_pence')::numeric;
  if amount<>trunc(amount) or amount not between 0 and 10000000 then return false; end if;
 end loop;
 return true;
end;
$$;

create or replace function private.valid_repair_decisions(lines jsonb, decisions jsonb)
returns boolean language plpgsql immutable security invoker set search_path=''
as $$
declare choice jsonb;
begin
 if decisions is null or jsonb_typeof(decisions)<>'array' then return false; end if;
 if jsonb_array_length(decisions)<>jsonb_array_length(lines) then return false; end if;
 for choice in select value from jsonb_array_elements(decisions) loop
  if choice not in ('"approve"'::jsonb,'"decline"'::jsonb) then return false; end if;
 end loop;
 return true;
end;
$$;
revoke all on function private.valid_repair_lines(jsonb),private.valid_repair_decisions(jsonb,jsonb) from public,anon;
grant execute on function private.valid_repair_lines(jsonb),private.valid_repair_decisions(jsonb,jsonb) to authenticated;

-- This restricted helper checks ownership without expanding the existing customer job-card SELECT policy,
-- which only exposes completed jobs. No private job fields are returned.
create or replace function private.owns_approval_job(gid uuid,jid uuid,open_only boolean default false)
returns boolean language sql stable security definer set search_path=''
as $$
 select auth.uid() is not null and exists (
   select 1 from public.job_cards j join public.garages g on g.id=j.garage_id
   where j.id=jid and j.garage_id=gid and j.user_id=auth.uid()
   and (not open_only or (j.status not in ('cancelled','completed') and g.status='active' and g.customer_portal))
 )
$$;
revoke all on function private.owns_approval_job(uuid,uuid,boolean) from public,anon;
grant execute on function private.owns_approval_job(uuid,uuid,boolean) to authenticated;

create table public.repair_approval_requests (
 id uuid primary key default gen_random_uuid(),
 garage_id uuid not null references public.garages(id),
 job_id uuid not null,
 inspection_id uuid not null references public.vehicle_health_checks(id),
 recipient_id uuid not null references auth.users(id),
 garage_name text not null,
 registration text not null,
 vehicle text not null,
 summary text not null check(length(trim(summary)) between 1 and 3000),
 lines jsonb not null check(private.valid_repair_lines(lines)),
 currency text not null default 'GBP' check(currency='GBP'),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 decisions jsonb check(decisions is null or private.valid_repair_decisions(lines,decisions)),
 decided_at timestamptz,
 decided_by uuid references auth.users(id),
 withdraw_requested boolean not null default false,
 withdrawn_at timestamptz,
 withdrawn_by uuid references auth.users(id),
 foreign key(job_id,garage_id) references public.job_cards(id,garage_id),
 unique(inspection_id),
 check ((decisions is null and decided_at is null and decided_by is null)
     or (decisions is not null and decided_at is not null and decided_by=recipient_id)),
 check ((not withdraw_requested and withdrawn_at is null and withdrawn_by is null)
     or (withdraw_requested and withdrawn_at is not null and withdrawn_by is not null and decisions is null))
);
create index repair_approval_recipient_idx on public.repair_approval_requests(recipient_id,created_at desc);
create index repair_approval_garage_idx on public.repair_approval_requests(garage_id,created_at desc);

create or replace function private.guard_repair_approval()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare j record; g record;
begin
 if auth.uid() is null then raise exception 'Sign-in required'; end if;
 if tg_op='INSERT' then
  if new.garage_id is distinct from private.active_garage_id() or
     coalesce(private.garage_role(new.garage_id),'') not in ('owner','manager','service_advisor') then raise exception 'Not authorised to issue'; end if;
  select id,user_id,registration,vehicle,status into j from public.job_cards
    where id=new.job_id and garage_id=new.garage_id;
  if not found or j.user_id is null or j.status in ('cancelled','completed') then
    raise exception 'An open job linked to a customer account is required';
  end if;
  if not exists(select 1 from public.vehicle_health_checks h where h.id=new.inspection_id and h.job_id=new.job_id and h.garage_id=new.garage_id and h.status='completed') then
    raise exception 'Completed inspection for this job required';
  end if;
  select name,currency,status,customer_portal into g from public.garages where id=new.garage_id;
  if not found or g.currency<>'GBP' or g.status<>'active' or not g.customer_portal then raise exception 'Active GBP customer portal required'; end if;
  new.recipient_id:=j.user_id; new.registration:=coalesce(j.registration,''); new.vehicle:=coalesce(j.vehicle,'');
  new.garage_name:=g.name; new.currency:='GBP';
  new.created_by:=auth.uid(); new.created_at:=clock_timestamp(); new.expires_at:=new.created_at+interval '7 days';
  new.decisions:=null; new.decided_by:=null; new.decided_at:=null;
  new.withdraw_requested:=false; new.withdrawn_by:=null; new.withdrawn_at:=null;
 else
  if old.decisions is not null or old.withdraw_requested then raise exception 'Approval record is already closed'; end if;
  if new.withdraw_requested then
   if new.garage_id is distinct from private.active_garage_id() or
      coalesce(private.garage_role(new.garage_id),'') not in ('owner','manager','service_advisor') or new.decisions is not null then
    raise exception 'Not authorised to withdraw';
   end if;
   new.withdrawn_by:=auth.uid(); new.withdrawn_at:=clock_timestamp();
  else
   if old.expires_at<=clock_timestamp() or old.recipient_id is distinct from auth.uid() or not private.owns_approval_job(old.garage_id,old.job_id,true) then
    raise exception 'Approval unavailable or expired';
   end if;
   if not private.valid_repair_decisions(old.lines,new.decisions) then raise exception 'Choose approve or decline for every line'; end if;
   new.decided_by:=auth.uid(); new.decided_at:=clock_timestamp();
  end if;
 end if;
 return new;
end;
$$;
revoke all on function private.guard_repair_approval() from public,anon;
grant execute on function private.guard_repair_approval() to authenticated;
create trigger repair_approval_guard before insert or update on public.repair_approval_requests
for each row execute function private.guard_repair_approval();

alter table public.repair_approval_requests enable row level security;
revoke all on public.repair_approval_requests from public,anon,authenticated;
grant select on public.repair_approval_requests to authenticated;
grant insert(garage_id,job_id,inspection_id,summary,lines) on public.repair_approval_requests to authenticated;
grant update(decisions,withdraw_requested) on public.repair_approval_requests to authenticated;

create policy "staff read repair approvals" on public.repair_approval_requests for select to authenticated
using(garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
create policy "staff issue repair approvals" on public.repair_approval_requests for insert to authenticated
with check(garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor'));
create policy "staff withdraw repair approvals" on public.repair_approval_requests for update to authenticated
using(garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor') and decisions is null and not withdraw_requested)
with check(garage_id=private.active_garage_id() and private.garage_role(garage_id) in ('owner','manager','service_advisor') and withdraw_requested and decisions is null);
create policy "customer read own repair approvals" on public.repair_approval_requests for select to authenticated
using(recipient_id=auth.uid() and private.owns_approval_job(garage_id,job_id));
create policy "customer respond to own repair approvals" on public.repair_approval_requests for update to authenticated
using(recipient_id=auth.uid() and private.owns_approval_job(garage_id,job_id,true) and decisions is null and not withdraw_requested and expires_at>now())
with check(recipient_id=auth.uid() and private.owns_approval_job(garage_id,job_id,true) and decisions is not null and not withdraw_requested and expires_at>now());
commit;
