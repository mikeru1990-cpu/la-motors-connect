#!/usr/bin/env bash
set -euo pipefail
# Deliberately locked to a loopback disposable database. No supplied production URL.
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=garage_os_ci_only PGDATABASE=garage_os_ci
unset DATABASE_URL SUPABASE_DB_URL
cd "$(dirname "$0")/../.."
psql -X -v ON_ERROR_STOP=1 -f tests/database/ci-bootstrap.sql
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
for migration in garage-os-commercial-foundation workshop-resource-planning vehicle-health-checks repair-approvals approved-repair-quotations invoice-payment-ledger reconciled-job-billing supplier-purchasing booking-workshop-integration unified-finance-authorisation supplier-goods-in la-motors-mot-availability customer-history-privacy controlled-invoice-issuance vat-invoice-issuance platform-administration platform-garage-lifecycle platform-subscription-proposals; do
 echo "::group::Commercial: $migration"
 psql -X -v ON_ERROR_STOP=1 -f "supabase/$migration.sql"
 echo "::endgroup::"
done
psql -X -v ON_ERROR_STOP=1 -f supabase/production-read-only-preflight.sql > /tmp/garage-os-preflight.log
psql -X -v ON_ERROR_STOP=1 -f tests/database/workflow-smoke.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/platform-admin.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/platform-lifecycle.sql

psql -X -v ON_ERROR_STOP=1 -f tests/database/platform-subscriptions.sql
