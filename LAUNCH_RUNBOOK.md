# KeyVault — Security, Configuration & Production Launch Runbook

This runbook is the required execution order for the remaining work. Complete each phase in order, record evidence, and do not move to production until every **Launch blocker** is closed. A checked item means it was actually verified, not merely implemented in code.

## Project status at handoff

- The project is a TanStack Start + React + TypeScript application using Supabase Auth/Postgres/Storage and Razorpay.
- Existing code includes customer/reseller/admin flows, server-side admin checks, encrypted digital-key storage, database purchase/refund/deposit functions, rate limiting, and payment reconciliation.
- Existing migrations define RLS for application tables and atomic purchase/deposit/refund/membership operations. The database migration history must still be checked against the live Supabase project before applying anything.
- This source archive does **not** contain proof that production credentials, email delivery, the owner admin account, Cloudflare Turnstile, live products, or the 30 real keys have been configured and tested.
- A private `payment-proofs` bucket migration has been added. Production Turnstile verification now fails closed when its keys are absent; local development remains usable without configured Turnstile.

## Phase 0 — Backup and environment inventory

- [ ] Confirm the Supabase project URL/ref is the intended production project.
- [ ] Export a database backup and record the restore procedure.
- [ ] Confirm the deployment target, domain, DNS, TLS, and rollback procedure.
- [ ] Confirm the business is authorized to distribute every digital key being sold.
- [ ] Copy `.env.example` to the deployment secret manager; do not commit `.env`.
- [ ] Ensure no service-role key, Razorpay secret, Turnstile secret, bootstrap secret, or encryption secret is prefixed with `VITE_`.
- [ ] Rotate any secret that has ever been committed, pasted into chat, or shared in an unsafe location.
- [ ] Generate independent high-entropy values for `KEY_ENCRYPTION_SECRET` and `ADMIN_BOOTSTRAP_SECRET`; store them in a password manager/secret manager.
- [ ] Back up `KEY_ENCRYPTION_SECRET` securely. Losing it makes already-imported encrypted keys unrecoverable. Do not rotate it without a tested re-encryption migration.

**Gate:** backup verified; production environment variables inventoried; secrets stored outside source control.

## Phase 1 — Security audit (highest priority)

### 1.1 RLS and database privileges
- [ ] Apply only migrations missing from the live database, in timestamp order, after reviewing the migration history.
- [ ] For every table in `public`, confirm RLS is enabled where customer data or privileged data exists.
- [ ] Verify customer A cannot read customer B's profile, wallet, deposits, orders, order items, payments, memberships, tickets, messages, notifications, or reseller pricing.
- [ ] Verify non-admin users cannot read `digital_keys` or `audit_logs` directly.
- [ ] Verify anonymous users can read only active public products/plans and cannot read account, payment, key, or wallet data.
- [ ] Verify only the service role can execute privileged RPCs such as `purchase_keys`, `admin_refund_order`, `admin_review_deposit`, `claim_first_admin`, and `buy_membership_with_wallet`.
- [ ] Verify all `SECURITY DEFINER` functions use a fixed `search_path` and explicit execution grants.
- [ ] Check that no client grant allows direct INSERT/UPDATE/DELETE to wallet balances or wallet transaction ledger rows.

### 1.2 Admin privilege security
- [ ] Create the owner account through the normal signup flow and verify its email first.
- [ ] Set `ADMIN_BOOTSTRAP_SECRET` only in the server deployment secret manager.
- [ ] Sign in as the owner and claim the first admin using the protected bootstrap flow.
- [ ] Confirm the admin role exists in `user_roles`; verify a second claim fails because bootstrap is locked.
- [ ] Remove `ADMIN_BOOTSTRAP_SECRET` from the deployment after the owner is activated.
- [ ] Verify every admin server function calls `assertAdmin` or performs an equivalent database role check; UI route hiding is not authorization.
- [ ] Enable MFA for the owner/admin identity in the authentication provider if available.

### 1.3 Wallet, purchase, refund and race-condition checks
- [ ] Confirm all money values are integer paise; never use floating-point currency arithmetic.
- [ ] Confirm wallet balance changes and ledger inserts happen in one database transaction/RPC.
- [ ] Confirm the purchase RPC locks the wallet row and uses `FOR UPDATE SKIP LOCKED` for inventory allocation.
- [ ] Confirm `(user_id, idempotency_key)` is unique for orders and retries do not charge twice.
- [ ] Confirm two simultaneous purchases cannot sell the same key or overdraw a wallet.
- [ ] Confirm refund locks the order, accepts only `paid` orders, marks it `refunded`, revokes all order keys, credits the wallet once, and writes an audit event.
- [ ] Confirm repeated refund attempts fail and do not add a second credit.
- [ ] Confirm deposit approval locks a pending request and credits the wallet exactly once.
- [ ] Confirm manual wallet adjustments are admin-only, require a reason, and create an immutable ledger/audit record.
- [ ] Confirm payment webhooks are signature-verified and idempotent; client success callbacks never credit money directly.

### 1.4 Key exposure prevention
- [ ] Confirm plaintext keys are never stored in database rows, logs, analytics, URLs, browser storage, or error reports.
- [ ] Confirm keys are encrypted server-side with `KEY_ENCRYPTION_SECRET` before insert and decrypted only after ownership + paid-order checks.
- [ ] Confirm the `digital_keys` table has no authenticated/anon SELECT policy and no client grants.
- [ ] Confirm key reveal verifies order owner, `paid` status, sold key state, and `sold_to` user on the server.
- [ ] Confirm key reveal endpoint has rate limiting and audit logging.
- [ ] Test that refunded/revoked keys cannot be revealed, including from an old browser tab.

### 1.5 API authorization, input and abuse controls
- [ ] Review every `createServerFn` and route handler: protected functions must use `requireSupabaseAuth`; admin functions must call `assertAdmin`.
- [ ] Validate all inputs with Zod and enforce maximum lengths, ranges, and allowed enums.
- [ ] Check rate limits for signup, login, reset, purchase, reveal, deposits, proof upload/view, support, and payment endpoints.
- [ ] Verify suspended accounts cannot purchase, deposit, or access reseller privileges.
- [ ] Confirm errors sent to customers do not reveal SQL, provider secrets, stack traces, or internal identifiers.
- [ ] Configure production HTTPS, secure headers, restrictive CORS/origin policy, and appropriate cookie/session settings at the hosting layer.

### 1.6 Storage security
- [ ] Apply `20261111090000_private_payment_proofs_bucket.sql` if it is not already applied.
- [ ] Verify `payment-proofs` bucket is private, max 5 MB, and accepts only JPEG/PNG/WebP.
- [ ] Verify no public read policy or public URL exists for proof images.
- [ ] Verify the proof-view server function first checks the deposit row under the caller's RLS context, then uses the service role to retrieve the object.
- [ ] Test customer A cannot view customer B's proof; test an admin can view a proof for review.
- [ ] Configure retention/deletion policy for old proof images and document who can access them.

**Gate:** security test evidence saved; no unresolved critical/high severity issue; all privileged data access tests pass.

## Phase 2 — Configuration and account activation

### 2.1 Environment configuration
Set these in the production host's secret manager (not in source code):

| Variable | Purpose | Exposure |
|---|---|---|
| `SUPABASE_URL` | Supabase project URL | Server |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase public/publishable key | Server config; safe to publish only as publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged database/storage access | Server secret only |
| `KEY_ENCRYPTION_SECRET` | AES-GCM key derivation | Server secret only; back up securely |
| `ADMIN_BOOTSTRAP_SECRET` | One-time first-admin activation | Server secret only; remove after use |
| `TURNSTILE_SITE_KEY` | Browser challenge site key | Public site key |
| `TURNSTILE_SECRET_KEY` | CAPTCHA verification | Server secret only |
| `RAZORPAY_KEY_ID` | Checkout key ID | Public-facing key ID |
| `RAZORPAY_KEY_SECRET` | Payment API/signature secret | Server secret only |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook signature secret | Server secret only |

- [ ] Ensure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` match the intended Supabase project if the generated client requires them.
- [ ] Do not set service-role, encryption, Turnstile secret, Razorpay secret, or admin bootstrap values under any `VITE_` variable.
- [ ] Verify production startup fails clearly when required server-only secrets are missing.

### 2.2 Owner admin account
- [ ] Owner signs up with the permanent business email.
- [ ] Verify email from the received link.
- [ ] Activate first admin using the bootstrap secret.
- [ ] Confirm Admin panel opens and customer account cannot access admin APIs.
- [ ] Remove bootstrap secret immediately and test the claim endpoint is disabled.

### 2.3 Turnstile
- [ ] Create Cloudflare Turnstile widget for the final production hostname(s).
- [ ] Add site key and secret key to deployment secrets.
- [ ] Test valid, missing, expired, and reused tokens for signup, login, and purchase.
- [ ] Confirm production protected actions fail closed if Turnstile is unavailable or unconfigured.
- [ ] Confirm development environment can be used without live Turnstile keys.

### 2.4 Email verification and password reset
- [ ] Configure custom SMTP in Supabase Auth (recommended for reliable production delivery).
- [ ] Set allowed redirect URLs for production domain and reset-password route.
- [ ] Test signup email delivery, link validity, expiry, and redirect.
- [ ] Test password reset email delivery and successful password update.
- [ ] Test expired/used reset links and ensure the UI shows a safe recovery message.
- [ ] Check SPF, DKIM, and DMARC for the sending domain; check spam folder and delivery logs.

**Gate:** owner admin activated; bootstrap secret removed; Turnstile and email delivery tests pass.

## Phase 3 — Real catalog and inventory

Only import keys the business is legally authorized to distribute. Never use sample, stolen, scraped, or unlicensed credentials.

### 3.1 Product master data

Fill this table with owner-approved values before enabling products:

| Product | Product ID/slug | Retail price (₹) | Wholesale price (₹) | Min resale (₹) | Max resale (₹) | Authorized source confirmed | Active |
|---|---|---:|---:|---:|---:|---|---|
| Crooks | To create | Pending owner | Pending owner | Pending owner | Pending owner | [ ] | [ ] |
| Zrex | To create | Pending owner | Pending owner | Pending owner | Pending owner | [ ] | [ ] |
| Silent Proxy | To create | Pending owner | Pending owner | Pending owner | Pending owner | [ ] | [ ] |

- [ ] Create Crooks product in Admin → Products.
- [ ] Create Zrex product in Admin → Products.
- [ ] Create Silent Proxy product in Admin → Products.
- [ ] Verify product names, descriptions, currency, retail/wholesale prices, resale bounds, active state, and displayed stock.
- [ ] Confirm wholesale price is not above retail price and reseller discount cannot produce a negative/invalid price.

### 3.2 Thirty-key import

Prepare a private CSV/text file with one authorized key per line, grouped by product. Do not paste keys into chat, tickets, screenshots, or documentation.

| Product | Expected keys | Imported | Duplicates | Failed | Stock verified |
|---|---:|---:|---:|---:|---|
| Crooks | Owner allocation |  |  |  | [ ] |
| Zrex | Owner allocation |  |  |  | [ ] |
| Silent Proxy | Owner allocation |  |  |  | [ ] |
| **Total** | **30** |  |  |  | [ ] |

- [ ] Confirm allocation of the 30 keys across products with the owner.
- [ ] Import through Admin → Products → Import keys; do not insert plaintext keys directly into SQL.
- [ ] Record import report: submitted, added, duplicate-in-batch, already-in-inventory, failed.
- [ ] Verify total available inventory equals the number of successfully imported keys.
- [ ] Confirm stored rows contain ciphertext and masked hints only; do not export plaintext after import.
- [ ] Confirm product stock and retail/wholesale pricing display correctly on public marketplace and reseller catalog.
- [ ] Keep products inactive until stock, price, and authorization are signed off; then activate.

**Gate:** all three products approved; exactly the expected 30 keys imported; stock and prices independently checked.

## Phase 4 — End-to-end testing (staging first)

Use dedicated test accounts and low-value/test inventory. Do not test with real customer accounts or real sale keys.

### 4.1 Customer signup → purchase → key reveal
- [ ] Create a new customer account and verify email.
- [ ] Sign in; confirm customer role is assigned by default.
- [ ] Add wallet funds using a controlled manual deposit request; approve from admin.
- [ ] Verify wallet balance and transaction ledger agree exactly.
- [ ] Buy one test product; verify order, wallet debit, and stock decrement.
- [ ] Reveal key from My Purchases; verify it is the exact test key and visible only to the purchaser.
- [ ] Sign in as another customer and confirm the order/key cannot be read or revealed.
- [ ] Refresh/retry purchase with same idempotency key; verify no duplicate charge/order.

### 4.2 Reseller membership → wholesale purchase
- [ ] Customer applies for reseller membership.
- [ ] Admin approves the plan; verify reseller role and membership expiry.
- [ ] Confirm reseller catalog shows the correct wholesale price/discount and quantity cap.
- [ ] Purchase a test key as reseller; verify wholesale total and wallet debit.
- [ ] Expire/revoke test membership and verify wholesale access is removed.

### 4.3 Wallet → manual deposit → approval
- [ ] Submit a deposit request with a valid proof image.
- [ ] Verify proof is private and cannot be accessed by URL without authorization.
- [ ] Admin opens proof, approves request, and enters a review note.
- [ ] Verify one wallet credit and one ledger row only.
- [ ] Attempt a second approval; verify it is rejected without another credit.
- [ ] Test rejection path and customer notification.

### 4.4 Refund workflow
- [ ] Admin refunds a paid test order.
- [ ] Verify order status changes to refunded, all purchased keys are revoked, wallet is credited once, and audit log is written.
- [ ] Verify refunded keys cannot be revealed.
- [ ] Attempt a second refund; verify no duplicate credit.

### 4.5 Admin actions and API authorization
- [ ] Test admin product create/edit/disable, key import, user suspend/activate, deposit review, membership review, refund, payment reconciliation, support response, and audit history.
- [ ] Repeat privileged API requests as a customer; expect forbidden/unauthorized responses.
- [ ] Verify every action is logged with actor, action, resource, timestamp, and safe metadata.
- [ ] Confirm no secret or full digital key appears in audit metadata or application logs.

### 4.6 Payment provider test mode
- [ ] Configure Razorpay test credentials and webhook URL.
- [ ] Test success, failure, cancellation, duplicate webhook, delayed webhook, amount mismatch, invalid signature, and reconciliation.
- [ ] Verify a payment is credited only after provider-side verification and once per payment reference.
- [ ] Switch to live credentials only after test-mode evidence is approved.

### 4.7 Responsive and browser tests
- [ ] Test current Chrome, Edge, Firefox, and Safari where available.
- [ ] Test mobile widths (320, 360, 390, 430 px), tablet, and desktop.
- [ ] Check signup/login, marketplace, product page, checkout, dashboard, wallet, reseller portal, admin tables, dialogs, proof upload/view, and navigation.
- [ ] Check keyboard navigation, visible focus, labels, contrast, reduced motion, and screen-reader-friendly errors.
- [ ] Check no horizontal overflow, clipped dialogs, hidden buttons, or unreadable tables.

**Gate:** all critical customer/reseller/admin/payment flows pass in staging; screenshots/logs/test results recorded.

## Phase 5 — Production build, browser QA and launch

- [ ] Run `bun test` (or `npm test`) and fix all failures.
- [ ] Run `bun run lint` and fix all errors/warnings that affect release quality.
- [ ] Run `bun run build` and confirm a clean production build.
- [ ] Deploy to a staging/preview URL and repeat smoke tests against the production-like environment.
- [ ] Check browser console, server logs, network requests, and failed API calls.
- [ ] Verify 404, 403, 429, validation, provider timeout, database outage, and unexpected 500 error handling.
- [ ] Verify production source maps/logging do not expose secrets or plaintext keys.
- [ ] Verify backups, monitoring, uptime alerts, error alerts, database capacity, and rollback plan.
- [ ] Verify legal pages, contact/support route, pricing, refund policy, and business contact details.
- [ ] Remove all QA accounts and test keys/orders only after retaining required test evidence.
- [ ] Remove temporary admin access from test users; keep only named owner/admin accounts.
- [ ] Run final production smoke test: signup, email verify, login, purchase, key reveal, reseller purchase, deposit approval, refund, logout.
- [ ] Owner signs off security, prices, inventory, terms, and production readiness.
- [ ] Enable public product sales and announce launch.

## Phase 6 — Post-launch controls (first 72 hours, then ongoing)

- [ ] Monitor failed logins, rate limits, admin actions, payment webhooks, failed purchases, refunds, and key reveals.
- [ ] Reconcile Razorpay payments and wallet ledger daily during the first 72 hours.
- [ ] Review audit logs for unexpected privilege changes and inventory operations.
- [ ] Confirm backup completion and test a restore on a non-production copy.
- [ ] Rotate operational credentials on a documented schedule and immediately after suspected exposure.
- [ ] Keep a support/escalation contact and incident response procedure available.

## Release sign-off

| Area | Owner | Evidence / link | Status | Date |
|---|---|---|---|---|
| Security & RLS |  |  | Blocked |  |
| Owner admin |  |  | Blocked |  |
| Turnstile & email |  |  | Blocked |  |
| Products & 30 keys |  |  | Blocked |  |
| E2E tests |  |  | Blocked |  |
| Production build & QA |  |  | Blocked |  |
| Final launch approval |  |  | Blocked |  |

**Important:** Do not mark the project production-ready merely because the frontend builds. Production readiness requires live database policy verification, secrets configured, email/CAPTCHA tests, real inventory sign-off, end-to-end evidence, and owner approval.
