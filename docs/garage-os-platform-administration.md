# Garage OS 339 — platform administration
Developer route: /garage-os/platform. Staging uses fictional directory records. Production route is an MFA-gated read-only candidate, not provisioned or deployed.

## Separation
Platform identity is a separate database allowlist, not a garage membership. The directory RPC checks an active operator UUID and the authenticated session's aal2 claim before returning explicit tenant metadata fields. It records successful directory reads in a private audit table. No service-role key in browser code, self-registration of operators, tenant impersonation, private job/customer records, or status/plan mutations.

## Activation gates
- Verify the correct L.A Motors Supabase project, schema and backups. Do not run this on Sharks.
- Execute reviewed incremental migration on a restored/staging database first. Verify private schema is not exposed in Data API and grants/RLS are as expected.
- Verify actual Supabase Auth, TOTP challenge, token refresh and revocation tests; the PostgreSQL CI stand-in cannot establish actual auth behavior. Review session expiry and recovery for privileged accounts.
- Provision only an explicitly verified separate administrator auth UUID via reviewed administrative process; no seeded account or guessed user UUID. MFA enrollment is an administrator-controlled prerequisite. Login screen supports already enrolled TOTP factors.
- Verify normal garage owner, staff, customer and anonymous accounts cannot call the directory; platform-only account receives no additional tenant memberships. Review legacy public garage policies separately.
- Verify audit retention and monitoring, pagination for larger directory, and privileged access revocation. Current read-only directory is intended for small tenant counts; Data API row cap needs pagination before scale.
- Status/plan/feature changes, onboarding, support sessions, subscriptions, audit viewer and real system monitoring are not implemented in 339. Avoid claiming complete suspension enforcement until existing tenant access is reviewed.
- No production deployment or provisioning in build 339.
