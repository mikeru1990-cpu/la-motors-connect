-- Garage OS 330: read-only production preflight. Run ONLY in the confirmed L.A Motors project.
-- Returns schema metadata and aggregate counts, never customer names, emails or booking rows.
begin transaction read only;
set local statement_timeout='30s';
select current_database() as database_name, current_setting('server_version') as postgres_version;
select t.table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls
from information_schema.tables t
join pg_namespace n on n.nspname=t.table_schema
join pg_class c on c.relnamespace=n.oid and c.relname=t.table_name
where t.table_schema='public' and t.table_type='BASE TABLE'
order by t.table_name;
select table_name,column_name,data_type,is_nullable,column_default
from information_schema.columns where table_schema='public'
order by table_name,ordinal_position;
select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies where schemaname in ('public','storage') order by schemaname,tablename,policyname;
select table_schema,table_name,grantee,privilege_type from information_schema.table_privileges
where table_schema in ('public','storage') and grantee in ('anon','authenticated','PUBLIC')
order by table_schema,table_name,grantee,privilege_type;
select n.nspname as schema_name,p.proname,pg_get_function_identity_arguments(p.oid) as args,
p.prosecdef as security_definer,has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','private') order by 1,2,3;
select c.relname as table_name,k.conname,pg_get_constraintdef(k.oid) as definition
from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' order by 1,2;
select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by 1,2;
-- This block is conditional so legacy, partially upgraded and commercial schemas can be inspected.
do $$
declare t text; count_rows bigint; null_tenants bigint; orphan_links bigint; duplicates bigint; matching bigint;
begin
 foreach t in array array['garages','garage_memberships','garage_services','bookings','customers','vehicles','job_cards','job_cost_items','quotes','invoices','inventory_parts','inventory_movements','supplier_purchase_orders','supplier_goods_receipts','invoice_payments','vehicle_health_checks','repair_approval_requests'] loop
  if to_regclass(format('public.%I',t)) is null then raise notice '%: missing',t;continue;end if;
  execute format('select count(*) from public.%I',t) into count_rows;
  raise notice '%: % rows',t,count_rows;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='garage_id') then
   execute format('select count(*) from public.%I where garage_id is null',t) into null_tenants;
   raise notice '%: % rows without garage ownership',t,null_tenants;
   if to_regclass('public.garages') is not null then
    execute format('select count(*) from public.%I x left join public.garages g on g.id=x.garage_id where x.garage_id is not null and g.id is null',t) into orphan_links;
    raise notice '%: % orphan garage links',t,orphan_links;
   end if;
  end if;
 end loop;
 if to_regclass('public.garages') is not null then
  execute 'select count(*) from public.garages where slug=''la-motors-stroud'' and id=''10000000-0000-0000-0000-000000000001''::uuid' into matching;
  raise notice 'Expected L.A Motors identity matches: % (must be 1 for existing commercial installation)',matching;
 end if;
 if to_regclass('public.job_cards') is not null then
  execute 'select count(*) from (select booking_id from public.job_cards where booking_id is not null group by booking_id having count(*)>1) d' into duplicates;
  raise notice 'Duplicate booking-to-job links: %',duplicates;
 end if;
 if to_regclass('public.invoices') is not null then
  execute 'select count(*) from (select job_id from public.invoices where job_id is not null and status<>''void'' group by job_id having count(*)>1) d' into duplicates;
  raise notice 'Jobs with multiple nonvoid invoices: % (review, do not delete automatically)',duplicates;
 end if;
 if to_regclass('public.quotes') is not null then
  execute 'select count(*) from (select job_id from public.quotes where job_id is not null and status in (''sent'',''accepted'') group by job_id having count(*)>1) d' into duplicates;
  raise notice 'Jobs with multiple sent/accepted quotes: %',duplicates;
 end if;
 if to_regclass('supabase_migrations.schema_migrations') is not null then
  execute 'select count(*) from supabase_migrations.schema_migrations' into matching;
  raise notice 'Registered migration entries: % (manual SQL may not be registered)',matching;
 end if;
end;
$$;
rollback;
