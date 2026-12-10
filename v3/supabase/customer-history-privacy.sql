-- Build 330 candidate: customer history exposes only a narrow safe projection.
-- Staff keep their existing workshop policy; customers cannot read internal job rows.
begin;
drop policy if exists "customer read own job cards" on public.job_cards;
drop policy if exists "customers read completed service history" on public.job_cards;
create or replace function private.customer_service_history(target_garage uuid)
returns table(id uuid,registration text,vehicle text,job_type text,description text,scheduled_date date,final_total numeric,status text,created_at timestamptz)
language sql stable security definer set search_path=''
as $$
 select j.id,j.registration,j.vehicle,j.job_type,''::text,j.scheduled_date,j.final_total,j.status,j.created_at
 from public.job_cards j join public.garages g on g.id=j.garage_id
 where auth.uid() is not null and j.user_id=auth.uid()
 and j.garage_id=target_garage and j.status='completed'
 and g.status='active' and g.customer_portal
 order by j.scheduled_date desc nulls last,j.created_at desc limit 30
$$;
revoke all on function private.customer_service_history(uuid) from public,anon;
grant execute on function private.customer_service_history(uuid) to authenticated;
create or replace function public.my_service_history(target_garage uuid)
returns table(id uuid,registration text,vehicle text,job_type text,description text,scheduled_date date,final_total numeric,status text,created_at timestamptz)
language sql stable security invoker set search_path=''
as $$ select * from private.customer_service_history(target_garage) $$;
revoke all on function public.my_service_history(uuid) from public,anon;
grant execute on function public.my_service_history(uuid) to authenticated;
-- The legacy helper is no longer needed once old customer policies are removed.
revoke execute on function public.customer_owns_job(uuid) from public,anon,authenticated;
commit;
