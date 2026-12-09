-- L.A Motors only: review against production catalogue before running.
-- Preserves existing workflow value and any confirmed price; no other garage changed.
begin;
do $$
declare gid uuid; affected integer;
begin
 select id into gid from public.garages where slug='la-motors-stroud' and id='10000000-0000-0000-0000-000000000001'::uuid;
 if gid is null then raise exception 'Verify L.A Motors workspace identity first'; end if;
 update public.garage_services
 set description='MOTs are now available. Request your preferred date and the garage will contact you to confirm your appointment.',
 secondary_label='Now taking MOT bookings',
 cta_label='Book Your MOT',
 price_label=case when trim(coalesce(price_label,''))='' or lower(trim(price_label))='coming soon' then 'Price on request' else price_label end,
 enabled=true,online_booking=true
 where garage_id=gid and code='MOT' and booking_value in ('MOT Interest','MOT','MOT Test');
 get diagnostics affected=row_count;
 if affected<>1 then raise exception 'Expected exactly one existing MOT service; review catalogue manually'; end if;
end;
$$;
commit;
