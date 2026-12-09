# Garage OS — Build 322 release-readiness audit
Date: 2026-12-09
Reviewed application commit: abace5a071e893e7c8134322de25e03d8b0204fa
Production main observed: bf658408e0f6d67a21f184732af0be3494c961ed (deployment 312)
Review branch: garage-os-313-tenant-safety

## Evidence and limits
- 42 Next.js page routes, one API route, 17 SQL files, 10 Node regression test suites.
- Validation run 48372056509 completed successfully (Node tests and TypeScript).
- The review branch is not deployed. The L.A Motors Supabase project is not visible to the connected account; no database changes, migrations, SQL execution, live role tests, production smoke tests or browser/device tests were performed.
- Source review focused on business-critical routes, commercial SQL, legacy billing, workspace resolution, PWA and deployment. It is not an exhaustive security penetration test.
- Added a non-deploying Next.js production compilation gate without real production credentials. Passing it does not establish runtime, database or Cloudflare compatibility.

## Build 322 scope
Persistent supplier order snapshots, supplier grouping, recorded order/cancellation status, tenant branding, active-workspace checks on stock/purchasing, candidate same-tenant movement and costing foreign keys and scoped adjustment RPC. Existing goods-in remains separate. No supplier contacts, purchase order receipt allocations, returns, credits or supplier invoice reconciliation added. Repeated receipt requests are not yet idempotent.

## Release blockers and acceptance gates
| Priority | Finding | Required acceptance evidence |
| --- | --- | --- |
| P0 | Production database inaccessible; bootstrap and incremental SQL unexecuted. | Identify correct L.A Motors project; read-only catalogue, row count, policies, grants, functions, backups and migration history audit. Verify existing tenant UUID and data. Apply ordered migrations to disposable copy, never rerun legacy bootstrap on production indiscriminately. |
| P0 | Global is_staff gates in dashboard, bookings, costing, customers, stock, reminders, performance, settings and team; shared getActiveStaffGarage may fall back to local or first membership. | Server-authoritative workspace selection; explicit garage-scoped reads/writes; role tests with two garages, multi-membership, customer, anon, disabled users and workspace changes. |
| P0 | Customer finance legacy accept_my_quote security-definer function has no explicit garage predicate or quote expiry check; foundation does not replace it. Job cards and finance use separate invoice paths. | One scoped transactional invoice service; verify original+extras, decline/withdraw, expired quotes, duplicate attempts, existing invoices, payment status and rollback. No invoice issued until review/authorisation matches. |
| P0 | Legacy SQL scripts can recreate global or permissive policies; commercial foundation drops some but not all historical policy names. Public garage table exposes active rows rather than a minimal public projection; completed job card policy exposes full rows including technician_notes. | Enumerate actual pg_policies and grants; reduce public/customer projections, verify no private notes or cross-tenant rows; avoid running scripts out of order. |
| P1 | Booking conversion uses multiple client-side writes and does not explicitly propagate user_id/garage_id in inserted job payload. | Atomic booking conversion, idempotent one-job linkage, ownership propagation, rollback, anonymous and signed-in bookings tested; staff create/manual job paths checked. |
| P1 | Performance and reminders read legacy invoice totals/status; partial balances and VAT/contribution not fully integrated. Hardcoded Liam/L.A Motors messages persist. | Compare dashboard figures to source ledger; outstanding amount in reminders; per-tenant branding; consent and delivery controls. |
| P1 | Purchase orders do not track goods receipt; direct stock table writes and old RPC retries need verification. Costing UI not yet tenant-scoped and permissions require review. | Ordered/partial/received/returned reconciliation; transactional stock/costing updates, audit and retry safety; negative stock and cross-tenant tests. |
| P1 | PWA offline is fallback only; push subscriber UI but no verified delivery worker/dispatch pipeline. | Android/iOS phone and desktop browser tests, safe offline queue/retry/sign-out; push delivery, token revocation, no private data cached across users. |
| P1 | CI uses npm install and no committed lockfile; tests do not execute SQL, simulate real browsers or exercise deployed Worker. | Pin dependencies/lockfile, npm ci, full Next and Cloudflare preview build, database integration tests and browser E2E smoke suite. |
| P2 | Native apps, biometric login, subscription billing/entitlements, multi-site, VIN/plate data, automated reminders and advanced supplier management remain incomplete. | Deliver after release-critical integration; verify licensing/consent and per-tenant isolation. |

## End-to-end acceptance sequence
1. Garage A and Garage B: onboarding, roles, active garage changes, service visibility, branding; verify no data leaks in UI or direct API.
2. Public booking and sales enquiries: correct tenant, correct queue, disabled services rejected, booking retries; customer links and anonymous flows.
3. Booking -> customer/vehicle -> job -> diary -> technician -> check-in -> VHC -> authorisation. Test failed writes and concurrent staff edits.
4. Approved/declined extras -> reconciled bill -> invoice -> deposit/partial/final payments -> receipt -> outstanding reminders; prevent duplicate billing and overpayment.
5. Parts stock -> supplier order -> partial goods-in -> issue to job -> returns -> cost and margin; reconcile inventory.
6. Owner dashboard and customer portal: totals agree, only appropriate records/fields visible, mobile responsive and keyboard accessible.
7. Verify backups, restore rehearsal, staging Worker, production smoke tests, migration order, rollback and operator sign-off.

Recommendation: next build should be integration/security hardening, not another disconnected feature. Do not merge to main or deploy before P0 gates are satisfied.
