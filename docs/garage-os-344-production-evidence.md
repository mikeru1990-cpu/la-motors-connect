# Garage OS 344 — production evidence and release hold
19 December 2026. Build 343's exact commit b4d517faa5f7c7940c68abccbf6c9554a712b544 passed application, PostgreSQL integration, browser smoke, release packaging and isolated staging. This is synthetic evidence, not a production readiness approval.

## What this build changes
- Adds a single-JSON, read-only catalog and aggregate collector based on the owner's supplied preflight. The older Build 330 script is retained for duplicate booking/job/quote/invoice checks.
- Covers 35 expected legacy, commercial and platform tables, plus metadata for public/private/storage relations, indexes, constraints, policies, effective role privileges, column-only grants, direct PUBLIC grants and function execution.
- Uses explicit missing-table indicators, aggregate null/orphan garage links, active L.A Motors identity and active owner counts. No customer names, emails, vehicle registrations, invoices or individual staff records are selected. Keep the internal schema report private; definitions/settings can contain sensitive configuration.
- The offline Node reviewer reports missing or concerning evidence and **always** returns HOLD. It does not interpret SQL policy correctness or prove accessibility or isolation. Its findings need manual review, including legitimately nullable garage links and intended public functions. The collector does not authenticate the database project by itself.
- CI checks an incomplete schema with a deliberately insecure test-only fixture, plus a representative upgraded schema and review unit tests. No migration or live database connection is added.

## Owner action needed
The connected Supabase account still exposes only the unrelated Sharks Team Manager project. **Do not run this collector there.** In the Supabase dashboard independently confirm the L.A Motors project ref `tgncfnszlbrxosfasarb`, using the existing production configuration or owner access. Do not change production configuration to make this check work.

With the correct project verified and owner permission to collect metadata, run `v3/supabase/production-read-only-preflight-v344.sql` in SQL Editor. It starts a read-only transaction, applies a statement timeout, returns one JSON result, and rolls back. Save just the result internally as JSON (not the editor history). Do not paste keys or any customer/staff data. An error, timeout, missing privilege or mismatch is a HOLD; retain the error and do not repair by granting access. Offline: `node v3/scripts/review-production-preflight.cjs evidence.json`. A review with no automatic findings is still HOLD.

## Release gates that remain independent
| Area | Required evidence |
|---|---|
| Database and tenant | Actual project, metadata, duplicate/cross-tenant link review, migration reconciliation and tested restoration. |
| Garage and staff | Real authentication/MFA, active membership, cross-garage isolation, revoked access, storage and job-flow checks. |
| Customer | Anonymous booking, scoped tracking, history privacy, access to own quotes/invoices, no other customer's data. |
| Platform | Owner MFA, real directory permissions; trial/lifecycle/subscription remain proposals, never live activation by preview. |
| Finance | Invoice and VAT rules, uniqueness, payment reversal/credit handling, owner validation, no real collection or charging. |
| Operational | Production MOT price, real devices, tested backups, cutover and rollback ownership, exact revision evidence. |

No production change or cutover authorized. Continue using the isolated staging preview until owner approval and all required evidence exist.
