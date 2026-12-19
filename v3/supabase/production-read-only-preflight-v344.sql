-- Garage OS Build 344: read-only evidence collection, NOT a migration.
-- Run only after independently confirming L.A Motors project tgncfnszlbrxosfasarb.
-- Returns one JSON value; no row-level customer, vehicle, staff or payment data.
-- Catalog definitions may contain sensitive implementation details: keep output private.
-- An incomplete/failed collection is not a pass. Never run against a different project.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog;
WITH expected(schema_name, name, stage) AS (
 VALUES
 ('public','bookings','legacy'),('public','customers','legacy'),('public','vehicles','legacy'),
 ('public','stock_vehicles','legacy'),('public','job_cards','legacy'),('public','quotes','legacy'),
 ('public','invoices','legacy'),('public','staff_users','legacy'),('public','customer_profiles','legacy'),
 ('public','customer_vehicles','legacy'),
 ('public','garages','commercial'),('public','garage_memberships','commercial'),
 ('public','garage_user_preferences','commercial'),('public','garage_invites','commercial'),
 ('public','garage_services','commercial'),('public','job_checkins','commercial'),
 ('public','garage_notifications','commercial'),('public','garage_notification_reads','commercial'),
 ('public','push_subscriptions','commercial'),('public','job_cost_items','commercial'),
 ('public','inventory_parts','commercial'),('public','inventory_movements','commercial'),
 ('public','workshop_technicians','commercial'),('public','workshop_technician_capacity','commercial'),
 ('public','workshop_job_allocations','commercial'),('public','vehicle_health_checks','commercial'),
 ('public','repair_approval_requests','commercial'),('public','invoice_payments','commercial'),
 ('public','supplier_purchase_orders','commercial'),('public','supplier_goods_receipts','commercial'),
 ('public','garage_invoice_configuration','commercial'),
 ('private','platform_operators','platform'),('private','platform_access_audit','platform'),
 ('private','platform_garage_changes','platform'),('private','platform_subscription_proposals','platform')
), catalog AS (
 SELECT n.nspname AS schema_name,c.relname AS name,c.oid,c.relkind::text AS kind,
 c.relrowsecurity AS rls_enabled,c.relforcerowsecurity AS force_rls,c.reloptions AS options,
 EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='garage_id' AND a.attnum>0 AND NOT a.attisdropped) AS has_garage_id
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','private','storage') AND c.relkind IN ('r','p','v','m','f')
), coverage AS (
 SELECT e.*,coalesce(c.kind IN ('r','p'),false) AS present,c.has_garage_id
 FROM expected e LEFT JOIN catalog c USING(schema_name,name)
), totals AS (
 SELECT c.schema_name,c.name,
 (xpath('/table/row/n/text()',query_to_xml(format('SELECT count(*) AS n FROM %I.%I',c.schema_name,c.name),false,false,'')))[1]::text::bigint AS total_rows,
 CASE WHEN c.has_garage_id THEN (xpath('/table/row/n/text()',query_to_xml(format('SELECT count(*) AS n FROM %I.%I WHERE garage_id IS NULL',c.schema_name,c.name),false,false,'')))[1]::text::bigint END AS null_garage_rows,
 CASE WHEN c.has_garage_id AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.garages') AND attname='id' AND attnum>0 AND NOT attisdropped)
 THEN (xpath('/table/row/n/text()',query_to_xml(format('SELECT count(*) AS n FROM %I.%I x WHERE x.garage_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.garages g WHERE g.id::text=x.garage_id::text)',c.schema_name,c.name),false,false,'')))[1]::text::bigint END AS orphan_garage_rows
 FROM catalog c JOIN expected e USING(schema_name,name) WHERE c.kind IN ('r','p') AND c.schema_name='public'
), columns AS (
 SELECT c.schema_name,c.name,a.attname AS column_name,format_type(a.atttypid,a.atttypmod) AS data_type,a.attnotnull AS not_null,a.atthasdef AS has_default
 FROM catalog c JOIN pg_attribute a ON a.attrelid=c.oid WHERE a.attnum>0 AND NOT a.attisdropped
), checks AS (
 SELECT CASE WHEN (SELECT count(*) FROM columns WHERE schema_name='public' AND name='garages' AND column_name IN ('id','slug','status'))=3
 AND EXISTS(SELECT 1 FROM coverage WHERE schema_name='public' AND name='garages' AND present)
 THEN (xpath('/table/row/n/text()',query_to_xml($q$SELECT count(*) AS n FROM public.garages WHERE id::text='10000000-0000-0000-0000-000000000001' AND slug='la-motors-stroud' AND status='active'$q$,false,false,'')))[1]::text::bigint END AS matching_active_tenant_one,
 CASE WHEN (SELECT count(*) FROM columns WHERE schema_name='public' AND name='garage_memberships' AND column_name IN ('garage_id','role','active'))=3
 AND EXISTS(SELECT 1 FROM coverage WHERE schema_name='public' AND name='garage_memberships' AND present)
 THEN (xpath('/table/row/n/text()',query_to_xml($q$SELECT count(*) AS n FROM public.garage_memberships WHERE garage_id::text='10000000-0000-0000-0000-000000000001' AND active::text IN ('true','t') AND role='owner'$q$,false,false,'')))[1]::text::bigint END AS tenant_one_active_owners,
 CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('supabase_migrations.schema_migrations') AND attname='version' AND attnum>0 AND NOT attisdropped)
 THEN query_to_xml('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version',false,false,'')::text END AS recorded_migration_versions
), policies AS (
 SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
 FROM pg_policies WHERE schemaname IN ('public','private','storage')
), constraints AS (
 SELECT c.schema_name,c.name,k.conname,k.contype::text AS kind,k.convalidated AS validated,pg_get_constraintdef(k.oid) AS definition
 FROM catalog c JOIN pg_constraint k ON k.conrelid=c.oid
), indexes AS (
 SELECT schemaname,tablename,indexname,indexdef FROM pg_indexes WHERE schemaname IN ('public','private','storage')
), grants AS (
 SELECT c.schema_name,c.name,g.role_name,p.privilege,
 has_schema_privilege(g.role_name,c.schema_name,'USAGE') AS schema_usage,
 has_table_privilege(g.role_name,c.oid,p.privilege) AS granted
 FROM catalog c CROSS JOIN (VALUES ('anon'),('authenticated')) g(role_name)
 CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) p(privilege)
), public_grants AS (
 SELECT c.schema_name,c.name,a.privilege_type FROM catalog c JOIN pg_class pc ON pc.oid=c.oid
 CROSS JOIN LATERAL aclexplode(coalesce(pc.relacl,acldefault('r',pc.relowner))) a WHERE a.grantee=0
), column_grants AS (
 SELECT c.schema_name,c.name,a.attname AS column_name,g.role_name,p.privilege
 FROM catalog c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
 CROSS JOIN (VALUES ('anon'),('authenticated')) g(role_name)
 CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) p(privilege)
 WHERE has_column_privilege(g.role_name,c.oid,a.attnum,p.privilege) AND NOT has_table_privilege(g.role_name,c.oid,p.privilege)
), functions AS (
 SELECT n.nspname AS schema_name,p.proname AS name,pg_get_function_identity_arguments(p.oid) AS arguments,
 p.prosecdef AS security_definer,p.proconfig AS settings,
 has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
 EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','private') AND p.prokind IN ('f','p')
)
SELECT jsonb_build_object(
 'format_version',344,'purpose','evidence only; no production activation',
 'transaction_read_only',current_setting('transaction_read_only')='on',
 'postgres_version',current_setting('server_version'),
 'checks',(SELECT to_jsonb(checks) FROM checks),
 'coverage',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name),'[]'::jsonb) FROM coverage t),
 'relations',(SELECT coalesce(jsonb_agg(to_jsonb(t)-'oid' ORDER BY t.schema_name,t.name),'[]'::jsonb) FROM catalog t),
 'row_counts',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name),'[]'::jsonb) FROM totals t),
 'columns',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name,t.column_name),'[]'::jsonb) FROM columns t),
 'policies',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schemaname,t.tablename,t.policyname),'[]'::jsonb) FROM policies t),
 'constraints',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name,t.conname),'[]'::jsonb) FROM constraints t),
 'indexes',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schemaname,t.tablename,t.indexname),'[]'::jsonb) FROM indexes t),
 'effective_grants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name,t.role_name,t.privilege),'[]'::jsonb) FROM grants t WHERE granted),
 'public_grants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name,t.privilege_type),'[]'::jsonb) FROM public_grants t),
 'column_only_grants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name,t.column_name,t.role_name,t.privilege),'[]'::jsonb) FROM column_grants t),
 'functions',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.name,t.arguments),'[]'::jsonb) FROM functions t)
) AS garage_os_preflight;
ROLLBACK;
