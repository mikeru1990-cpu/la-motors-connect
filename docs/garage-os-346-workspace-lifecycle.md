# Build 346 — workspace and lifecycle protection
- Build 345: all five checks passed; MOT-first homepage in isolated staging.
- Candidate SQL restricts browser changes to garage identity, plan, trial expiry and status; owner/manager ordinary settings remain editable. Private trial onboarding no longer auto-activates.
- Suspended/cancelled or revoked memberships cannot provide staff authority. An invalid explicitly selected workspace returns no active garage rather than silently switching; dashboard offers an explicitly chosen authorised alternative.
- Exact dashboard path registry, including supported dynamic quote/invoice routes, rejects malformed or unknown routes.
- Disposable database CI tests owner, manager, technician, viewer, customer, suspension, revoked access and explicit recovery. Existing platform MFA and lifecycle proposal tests remain in CI.
- Trial expiry and subscription entitlements are not live enforcement, and customer historical document access is intentionally not changed here. Platform activation remains a proposal. Real REST/Auth/storage tests and production reconciliation/backup remain outstanding.
- No production migration or cutover authorised. Staging is synthetic and has no production credentials.
