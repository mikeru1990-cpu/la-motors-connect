#!/usr/bin/env bash
set -euo pipefail
# Deliberately locked to a loopback disposable database. No supplied production URL.
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=garage_os_ci_only PGDATABASE=garage_os_ci
unset DATABASE_URL SUPABASE_DB_URL
cd "$(dirname "$0")/../.."
psql -X -v ON_ERROR_STOP=1 -f tests/database/ci-bootstrap.sql
# Verify the collector can handle an incomplete schema, and sees PUBLIC grants.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create table public.garage_os_preflight_fixture(id int);
grant select on public.garage_os_preflight_fixture to public;
create function public.garage_os_preflight_fixture() returns int language sql security definer as 'select 1';
SQL
psql -X -qAt -v ON_ERROR_STOP=1 -f supabase/production-read-only-preflight-v344.sql > /tmp/garage-os-preflight-empty.json
node - <<'JS'
const assert=require('node:assert/strict');
const r=JSON.parse(require('node:fs').readFileSync('/tmp/garage-os-preflight-empty.json','utf8'));
const review=require('./scripts/review-production-preflight.cjs').review(r);
assert.equal(r.transaction_read_only,true);
assert.equal(r.checks.matching_active_tenant_one,null);
assert.ok(r.coverage.every(t=>t.present===false));
assert.ok(r.public_grants.some(g=>g.name==='garage_os_preflight_fixture'&&g.privilege_type==='SELECT'));
assert.ok(review.blockers.some(b=>b.includes('garage_os_preflight_fixture')&&b.includes('without RLS')));
assert.ok(review.reviewItems.some(b=>b.includes('garage_os_preflight_fixture')&&b.includes('callable by PUBLIC')));
JS
psql -X -v ON_ERROR_STOP=1 <<'SQL'
drop function public.garage_os_preflight_fixture();
drop table public.garage_os_preflight_fixture;
SQL
# The order below is a representative clean-room legacy-to-commercial upgrade,
# not a verified production migration history.
for migration in schema customer-portal-migration customer-booking-tracking customer-workshop-status customer-portal-phase2 customer-finance-access production-hardening workshop-operations-phase3; do
 echo "::group::Legacy: $migration"
 psql -X -v ON_ERROR_STOP=1 -f "supabase/$migration.sql"
 echo "::endgroup::"
done
psql -X -v ON_ERROR_STOP=1 <<'SQL'
-- New commercial tables must rely on explicit grants.
alter default privileges in schema public revoke select,insert,update,delete on tables from authenticated;
alter default privileges in schema public revoke select on tables from anon;
alter default privileges in schema public revoke usage,select on sequences from authenticated;
SQL
for migration in garage-os-commercial-foundation workshop-resource-planning vehicle-health-checks repair-approvals approved-repair-quotations invoice-payment-ledger reconciled-job-billing supplier-purchasing booking-workshop-integration unified-finance-authorisation supplier-goods-in la-motors-mot-availability customer-history-privacy controlled-invoice-issuance vat-invoice-issuance platform-administration platform-garage-lifecycle platform-subscription-proposals workspace-lifecycle-hardening; do
 echo "::group::Commercial: $migration"
 psql -X -v ON_ERROR_STOP=1 -f "supabase/$migration.sql"
 echo "::endgroup::"
done
psql -X -v ON_ERROR_STOP=1 -f supabase/production-read-only-preflight.sql > /tmp/garage-os-preflight.log
psql -X -qAt -v ON_ERROR_STOP=1 -f supabase/production-read-only-preflight-v344.sql > /tmp/garage-os-preflight-upgraded.json
node - <<'JS'
const assert=require('node:assert/strict');
const r=JSON.parse(require('node:fs').readFileSync('/tmp/garage-os-preflight-upgraded.json','utf8'));
const review=require('./scripts/review-production-preflight.cjs').review(r);
assert.equal(r.transaction_read_only,true);
assert.equal(r.checks.matching_active_tenant_one,1);
assert.ok(r.coverage.every(t=>t.present===true),'missing candidate tables: '+JSON.stringify(r.coverage.filter(t=>!t.present)));
assert.ok(r.row_counts.some(t=>t.name==='garages'&&t.total_rows===1));
assert.ok(r.functions.some(f=>f.name==='platform_directory'));
assert.ok(r.policies.length>0 && r.constraints.length>0 && r.indexes.length>0);
assert.equal(review.decision,'HOLD');
JS
node scripts/review-production-preflight.cjs /tmp/garage-os-preflight-upgraded.json
psql -X -v ON_ERROR_STOP=1 -f tests/database/workflow-smoke.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/platform-admin.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/platform-lifecycle.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/platform-subscriptions.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/workspace-lifecycle.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/staff-invitations.sql
