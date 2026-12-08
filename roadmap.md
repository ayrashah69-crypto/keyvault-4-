# KeyVault Roadmap

This roadmap tracks code and operational readiness. Use [LAUNCH_RUNBOOK.md](./LAUNCH_RUNBOOK.md) for the exact execution order, evidence requirements, and release gates.

## Implemented in source (requires live verification)
- [x] TanStack Start + React + TypeScript application and Supabase integration
- [x] Customer registration/login, email verification flow, password reset flow
- [x] Customer dashboard, purchases, wallet, deposits, support and profile
- [x] Reseller membership, wholesale catalog, reseller portal and purchase flow
- [x] Admin screens for users, products, orders/refunds, deposits, payments, memberships, support and audit
- [x] Server-side admin role checks in privileged server functions
- [x] Database RLS policies and privileged RPCs for purchase, refund, deposits, membership and rate limiting
- [x] AES-GCM encrypted digital-key storage and server-side key reveal checks
- [x] Razorpay order/verification/webhook/reconciliation code
- [x] Private payment proof upload/view server workflow
- [x] Production Turnstile fail-closed guard when keys are missing
- [x] Private payment-proofs bucket migration added

## Remaining work — execute in this order
- [ ] Phase 0: backup, production project confirmation, secret inventory and rotation
- [ ] Phase 1: live RLS/privilege audit, admin security, wallet/key/API/race-condition tests, storage verification
- [ ] Phase 2: owner admin activation, Turnstile configuration, SMTP/email verification/reset delivery tests
- [ ] Phase 3: create Crooks, Zrex and Silent Proxy; confirm prices and import exactly 30 authorized keys
- [ ] Phase 4: customer purchase/reveal, reseller wholesale, manual deposit approval, refund, admin and browser/mobile tests
- [ ] Phase 5: test/lint/production build, staging browser QA, error handling, security fixes and owner launch approval
- [ ] Phase 6: post-launch monitoring, payment reconciliation, backup verification and incident readiness

## Explicit blockers / owner inputs
- [ ] Owner's verified account email for admin activation
- [ ] Production Supabase environment and confirmation of applied migrations
- [ ] Cloudflare Turnstile site/secret keys and allowed hostnames
- [ ] Custom SMTP provider/settings and sender domain authentication
- [ ] Razorpay test/live credentials and webhook configuration
- [ ] Crooks/Zrex/Silent Proxy product descriptions, approved retail/wholesale/resale prices
- [ ] Allocation of the 30 authorized keys across the three products
- [ ] Final domain, legal/business details, and production deployment target

## Release policy
No phase is complete until the runbook's evidence is recorded. Do not enable public sales while any critical/high security issue, missing secret, unverified owner admin, untested payment flow, or unapproved inventory/pricing remains.
