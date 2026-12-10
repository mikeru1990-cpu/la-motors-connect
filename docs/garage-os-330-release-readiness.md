# Garage OS 330 — release decision and runbook
Reviewed 2026-12-10. Production remains main bf658408e0f6d67a21f184732af0be3494c961ed / deployment 312. Review branch is not a deployed app.

## Decision: HOLD commercial production rollout
Evidence: build 329 PostgreSQL integration run 48425165626 passed using synthetic users and a clean legacy-to-commercial upgrade in plain PostgreSQL 17 with auth/storage stand-ins. Browser runner failure 48425165595 was an OS compatibility error, corrected by pinning Ubuntu 24.04 and Playwright 1.65.2. Browser run 48595893093 passed. Application run 48595893026 passed. These results predate the 330 privacy candidate and do not prove production compatibility. Latest branch checks must be rerun and pass.

## Release gates (all required, not satisfied by this document)
- [ ] Confirm the actual production database project and correct account. The connected Supabase account currently exposes only the unrelated Sharks project; do not query or modify it for Garage OS.
- [ ] Establish the existing L.A Motors database schema, policy/grant/function definitions and aggregate integrity using v3/supabase/production-read-only-preflight.sql. Never run the legacy bootstrap on production as a blanket upgrade.
- [ ] Verify tenant UUID, existing users/memberships, service availability, live data and recorded migration history. Review public/customer data projection, suspended garage enforcement, direct client writes, storage and legacy staff privileges.
- [ ] Verify backup availability and restore a copy into an isolated environment. Reconcile actual schema differences and prove migrations on the copy. No destructive duplicate cleanup without business review.
- [ ] Resolve customer history privacy test results; test Supabase REST/auth/storage, multi-membership switches, revoked roles, all legacy routes and customer/anonymous access.
- [ ] Complete actual invoice issuance. The current review RPC is intentionally disabled, and the new finance candidate blocks older direct issuance; do not release commercial billing until source locks, grants, VAT treatment, immutable terms, invoice uniqueness and payment transitions are reconciled and tested.
- [ ] Confirm Liam's actual MOT price. Keep price on request if unconfirmed. Verify catalogue and homepage both display enabled booking state. Existing MOT booking key is retained.
- [ ] Confirm returns, credits, stock adjustment integrity, manual stock receipt safeguards, account-switch stale state, date handling and reporting completeness. Decide which noncritical unfinished features are explicitly deferred and disable unavailable entry points.
- [ ] Pass exact release SHA's application, database, browser, Cloudflare packaging and dependency security checks. Resolve high/critical findings; pin dependency versions and commit a tested lockfile before release. Dependency report is a release artifact, not an assurance of safety.
- [ ] Deploy to an isolated staging Worker and database (not the current live URL), with synthetic records and no production credentials. Smoke test real iOS/Android and desktop; no write tests on production customers.
- [ ] Obtain owner approval for a planned cutover and documented restoration approach. Test rollback compatibility with schema changes; previous Worker rollback alone does not undo database changes.
- [ ] Verify production smoke tests after authorised cutover. Confirm booking, staff login, correct tenant, finance, and public catalogue. Monitor errors and preserve old version until confirmed.

## Current checks
- Application: node regression tests, TypeScript, Next production build.
- Database: ordered representative legacy and commercial migrations; synthetic MOT booking, booking conversion, ownership, approvals, goods-in, payment retries, plus latest customer history privacy cases. PostgreSQL test is not a complete Supabase runtime test. New read-only preflight runs in CI.
- Browser: 390/768/1440px Chromium public MOT booking review and unauthenticated private-route block; no live submit, signed-in staff UX or physical device coverage.
- Release validation: build OpenNext Worker package without real credentials, audit production dependency high/critical vulnerabilities, upload full npm advisory report. No deployment.
- No production migration, Worker deployment or secret change has been made in build 330.

## Permanent addresses
Live: https://la-motors-connect-v3.mikeru1990.workers.dev/
Development: https://github.com/mikeru1990-cpu/la-motors-connect/tree/garage-os-313-tenant-safety
Production DB reference to verify: tgncfnszlbrxosfasarb (not visible in connected account).
