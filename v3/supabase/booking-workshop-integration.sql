-- Build 324: atomic booking conversion candidate. Requires audited commercial foundation.
-- No production data changes performed by this review. Validate existing links before applying.
begin;
-- Fail rather than choose arbitrarily between pre-existing duplicate job cards.
do $$
begin
 if exists(select 1 from public.job_cards where booking_id is not null group by booking_id having count(*)>1) then
  raise exception 'Duplicate booking/job links require reconciliation before activation';
 end if;
end;
$$;
create unique index job_cards_one_booking_uidx on public.job_cards(booking_id) where booking_id is not null;
create unique index if not exists bookings_id_garage_uidx on public.bookings(id,garage_id);
create unique index if not exists customers_id_garage_uidx on public.customers(id,garage_id);
create unique index if not exists vehicles_id_garage_uidx on public.vehicles(id,garage_id);
alter table public.job_cards add constraint job_cards_booking_tenant_fk foreign key(booking_id,garage_id) references public.bookings(id,garage_id);
alter table public.job_cards add constraint job_cards_customer_tenant_fk foreign key(customer_id,garage_id) references public.customers(id,garage_id);
alter table public.job_cards add constraint job_cards_vehicle_tenant_fk foreign key(vehicle_id,garage_id) references public.vehicles(id,garage_id);
alter table public.vehicles add constraint vehicles_customer_tenant_fk foreign key(customer_id,garage_id) references public.customers(id,garage_id);

create or replace function public.confirm_workshop_booking(target_booking uuid, expected_garage uuid)
returns uuid language plpgsql security invoker set search_path=''
as $$
declare b public.bookings%rowtype; j public.job_cards%rowtype; gid uuid; cid uuid; vid uuid; result_id uuid; reg text; phone_key text; customer_count bigint; vehicle_count bigint; current_owner uuid;
begin
 gid:=private.active_garage_id();
 if auth.uid() is null or gid is null or gid is distinct from expected_garage
 or not coalesce(private.has_garage_permission(gid,'workshop'),false)
 or not coalesce(private.has_garage_permission(gid,'customers'),false) then raise exception 'Active workshop and customer permission required'; end if;
 select * into b from public.bookings where id=target_booking and garage_id=gid for update;
 if not found then raise exception 'Booking unavailable in this garage'; end if;
 if b.service in ('Vehicle Viewing','Vehicle Sourcing','Part Exchange Valuation') or coalesce(b.notes,'') ~* '(part exchange|part-exchange|px\y)' then raise exception 'Sales enquiries cannot be converted to workshop jobs'; end if;
 select * into j from public.job_cards where booking_id=b.id and garage_id=gid;
 if found then
  if j.user_id is distinct from b.user_id then raise exception 'Existing job ownership requires review'; end if;
  if b.status='cancelled' or j.status='cancelled' then raise exception 'Cancelled booking requires review'; end if;
  if b.status='pending' and j.status='booked' then update public.bookings set status='confirmed' where id=b.id and garage_id=gid; end if;
  return j.id;
 end if;
 if b.status<>'pending' then raise exception 'Only new workshop requests may be converted'; end if;
 reg:=upper(regexp_replace(trim(b.registration),'[^A-Za-z0-9]','','g'));
 phone_key:=regexp_replace(b.phone,'[^0-9]','','g');
 if length(reg) not between 5 and 12 or length(phone_key)<7 or length(trim(b.customer_name))<2 then raise exception 'Review invalid booking identity'; end if;
 -- Lock identity keys in consistent order to serialize conversions across bookings.
 perform pg_advisory_xact_lock(hashtextextended(gid::text||':customer:'||phone_key,324));
 perform pg_advisory_xact_lock(hashtextextended(gid::text||':vehicle:'||reg,324));
 select count(*) into customer_count from public.customers c where c.garage_id=gid and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=phone_key;
 if customer_count>1 then raise exception 'Multiple matching customers: reconcile before conversion'; end if;
 if customer_count=1 then
  select id into cid from public.customers c where c.garage_id=gid and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=phone_key and lower(trim(c.name))=lower(trim(b.customer_name));
  if cid is null then raise exception 'Matching phone has different customer name; review manually'; end if;
 else
  insert into public.customers(garage_id,name,phone) values(gid,trim(b.customer_name),b.phone) returning id into cid;
 end if;
 select count(*) into vehicle_count from public.vehicles v where v.garage_id=gid and upper(regexp_replace(trim(v.registration),'[^A-Za-z0-9]','','g'))=reg;
 if vehicle_count>1 then raise exception 'Multiple matching vehicles: reconcile before conversion'; end if;
 if vehicle_count=1 then
  select id,customer_id into vid,current_owner from public.vehicles v where v.garage_id=gid and upper(regexp_replace(trim(v.registration),'[^A-Za-z0-9]','','g'))=reg;
  if current_owner is distinct from cid then raise exception 'Vehicle belongs to a different customer; verify ownership manually'; end if;
 else
  insert into public.vehicles(garage_id,customer_id,registration,make,model) values(gid,cid,reg,nullif(trim(b.vehicle),''),null) returning id into vid;
 end if;
 -- Copy authenticated booking ownership, not the staff member's account.
 insert into public.job_cards(garage_id,user_id,customer_id,vehicle_id,booking_id,customer_name,phone,registration,vehicle,job_type,description,scheduled_date,status)
 values(gid,b.user_id,cid,vid,b.id,b.customer_name,b.phone,reg,coalesce(b.vehicle,''),case when b.service='MOT Interest' then 'MOT' else b.service end,coalesce(b.notes,''),b.preferred_date,'booked')
 returning id into result_id;
 update public.bookings set status='confirmed' where id=b.id and garage_id=gid and status='pending';
 if not found then raise exception 'Booking confirmation failed; transaction rolled back'; end if;
 return result_id;
end;
$$;
revoke all on function public.confirm_workshop_booking(uuid,uuid) from public,anon;
grant execute on function public.confirm_workshop_booking(uuid,uuid) to authenticated;
commit;
