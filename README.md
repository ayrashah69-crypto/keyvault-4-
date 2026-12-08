# Key Exchange Hub

PROJECT: PUBG PANEL KEY RESELLER PLATFORM

Act as a senior full-stack developer, UI/UX designer, database architect, and application security engineer.

Build a complete, professional, animated gaming digital marketplace from scratch. Do not use an existing website template or reuse an existing project’s code.

The platform will allow an owner to sell authorized digital panel license keys, manage reseller memberships, set wholesale prices, and allow approved resellers to purchase keys and resell them with their own markup.

IMPORTANT: The platform must only support digital products and keys that the website owner is legally authorized to distribute.

1. DESIGN AND VISUAL STYLE

Create a premium gaming-inspired design.

Visual direction:

* Dark black and charcoal backgrounds.
* Neon green and electric blue accents.
* Glassmorphism cards.
* Subtle gradients and glowing borders.
* Smooth page transitions.
* Animated dashboard statistics.
* Interactive buttons and hover effects.
* Beautiful loading animations and skeleton screens.
* Responsive mobile navigation.
* Premium gaming marketplace aesthetics.
* Professional typography and clean spacing.

Avoid:

* Generic templates.
* Excessive glowing effects.
* Distracting animations.
* Cluttered layouts.
* Fake statistics or fake testimonials.

Use Framer Motion for smooth animations.

Respect reduced-motion accessibility settings and ensure the website performs well on low-end mobile devices.

2. TECHNOLOGY STACK

Frontend:

* React.
* TypeScript.
* Vite.
* Tailwind CSS.
* Framer Motion.
* React Router.

Backend:

* Node.js.
* Express.js.
* TypeScript.

Database:

* PostgreSQL.

Authentication:

* Secure server-side sessions.
* Argon2id password hashing.
* Email verification.
* Password reset.
* Role-based access control.

Security:

* Cloudflare Turnstile CAPTCHA.
* Server-side CAPTCHA verification.
* Input validation with Zod.
* Rate limiting.
* Secure HTTP-only cookies.
* CSRF protection where applicable.
* Database transactions.
* Audit logs.
* Environment variables for secrets.

Deployment:

* Frontend on Vercel or an equivalent platform.
* Backend on a suitable Node.js hosting provider.
* PostgreSQL on a managed database provider.

Do not place database credentials, payment secrets, CAPTCHA secrets, or administrative secrets in frontend code.

3. PUBLIC WEBSITE

Create these pages:

1. Home
2. Marketplace
3. Product Details
4. Login
5. Register
6. Forgot Password
7. Reseller Program
8. Contact
9. Terms and Conditions
10. Privacy Policy
11. Refund Policy

Homepage sections:

* Animated hero section.
* Gaming-inspired background.
* Headline: “Your Digital Gaming Marketplace.”
* Subtitle explaining the authorized digital key marketplace.
* Explore Marketplace button.
* Become a Reseller button.
* Featured products.
* How It Works section.
* Reseller benefits.
* Frequently Asked Questions.
* Footer with legal links.

Do not use copyrighted PUBG artwork or logos without permission. Use original gaming-inspired graphics.

4. CAPTCHA SYSTEM

Integrate Cloudflare Turnstile.

Requirements:

* Display a human-verification challenge when a visitor opens a protected entry page.
* Require verification before registration.
* Require verification before login.
* Require verification before sensitive purchase actions.
* Verify CAPTCHA tokens on the backend.
* Reject missing, invalid, expired, or reused verification tokens.
* Add server-side rate limits.
* Do not trust a frontend-only CAPTCHA implementation.

Use environment variables:

TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=

The site key may be exposed to the browser. The secret key must remain server-side.

Avoid requiring CAPTCHA on every page navigation. Use a secure, session-aware verification flow that protects sensitive actions without creating unnecessary friction.

5. AUTHENTICATION AND USER ACCOUNTS

Implement a complete authentication system.

Registration fields:

* Username.
* Email.
* Password.
* Confirm password.
* Terms acceptance.
* CAPTCHA verification.

Login fields:

* Email or username.
* Password.
* CAPTCHA verification when required.

Account features:

* User profile.
* Change password.
* Email verification.
* Password reset.
* Login history.
* Account status.
* Logout from all sessions.

All new users must receive the customer role by default.

Never allow a user to assign themselves an administrator role through registration, profile editing, or a frontend request.

6. CUSTOMER DASHBOARD

Create a personalized customer dashboard.

Sidebar:

* Overview.
* Marketplace.
* My Purchases.
* Wallet.
* Deposit Requests.
* Transactions.
* Support Tickets.
* Profile.
* Logout.

Dashboard cards:

* Available wallet balance.
* Total purchases.
* Recent transactions.
* Pending deposit requests.

My Purchases must display only the authenticated user’s purchases.

Purchased keys must only become visible after a valid, confirmed purchase.

Never expose another user’s keys or private order information.

7. RESELLER MEMBERSHIP SYSTEM

Add a “JOIN RESELLER PROGRAM” button to the customer dashboard.

Create a reseller membership page with configurable plans.

Example plans:

STARTER

* Example membership price: ₹299.
* Access to reseller wholesale pricing.

PRO

* Example membership price: ₹599.
* Access to improved wholesale pricing.

PREMIUM

* Example membership price: ₹999.
* Access to the highest permitted reseller discount.

These are sample prices only. The administrator must be able to change them.

Membership workflow:

1. Customer opens the reseller program.
2. Customer selects a plan.
3. Server creates a pending membership order.
4. Customer completes payment.
5. Backend verifies payment independently.
6. Membership becomes active.
7. Reseller dashboard becomes available.

Never activate membership solely because a browser reports that payment succeeded.

Store:

* Membership plan.
* Membership start date.
* Membership expiry date.
* Payment reference.
* Membership status.
* Purchase history.

The administrator must be able to suspend or revoke reseller access with an audit record.

8. RESELLER DASHBOARD

Create a separate reseller dashboard.

Sidebar:

* Overview.
* Wholesale Marketplace.
* My Keys.
* My Orders.
* Pricing and Markup.
* Wallet.
* Transactions.
* Membership.
* Support.
* Profile.

Dashboard information:

* Current membership.
* Available balance.
* Total key purchases.
* Recent orders.
* Configured selling prices.
* Estimated gross margin.

Only approved, active resellers may access wholesale purchasing features.

9. WHOLESALE PRICING AND RESELLER COMMISSION

The administrator controls the base wholesale price.

Example:

Wholesale price: ₹100.
Reseller selling price: ₹150.
Estimated gross margin: ₹50.

Allow the reseller to configure a selling price within the administrator’s pricing rules.

Pricing requirements:

* Wholesale price is controlled by the server.
* Resellers cannot edit their wholesale cost.
* Validate selling prices on the backend.
* Support minimum and maximum selling-price rules.
* Display the estimated gross margin.
* Update the displayed margin when the selling price changes.

Important distinction:

If a reseller buys a key for ₹100 and later sells it for ₹150, the gross margin is ₹50 only after a successful ₹150 sale.

Purchasing a key does not itself create commission income.

If the platform processes the customer’s resale transaction, record the sale and calculate the actual margin after applicable fees, refunds, and other deductions.

If resellers sell keys outside the platform, show the markup as an estimate rather than falsely recording an external sale.

10. DIGITAL KEY MANAGEMENT

Create an inventory system for authorized digital license keys.

Product fields:

* Product name.
* Product description.
* Product category.
* Product image.
* Retail price.
* Wholesale price.
* Stock availability.
* Active/inactive status.

Key inventory fields:

* Key ID.
* Product ID.
* Encrypted key value.
* Inventory status.
* Purchase assignment.
* Created date.

Inventory statuses:

* Available.
* Reserved.
* Sold.
* Revoked.

Administrator features:

* Add individual keys.
* Import authorized keys using a validated CSV file.
* View available inventory.
* View sold inventory.
* Disable a product.
* Revoke a compromised key.
* View key assignment history.

Never show full key values in public product listings or administrator tables unnecessarily.

Encrypt sensitive key values at rest and restrict decryption to authorized server-side operations.

Never include real keys in source code, test fixtures, logs, or public API responses.

11. BUYING WORKFLOW

When a customer or reseller purchases a key:

1. Verify authentication.
2. Verify CAPTCHA where required.
3. Verify account status.
4. Check the user’s role and membership.
5. Validate the product and current server-side price.
6. Check available inventory.
7. Create a pending order.
8. Process or verify payment.
9. Atomically reserve and assign one available key.
10. Deduct the wallet balance only once, if a wallet payment is used.
11. Mark the order as paid.
12. Display the purchased key in My Purchases or My Keys.
13. Record the transaction and audit event.

Use database transactions and appropriate locking to prevent two users from purchasing the same key.

Make payment processing idempotent so duplicate payment notifications cannot create duplicate purchases or wallet deductions.

If a purchase fails, handle reservations, refunds, and wallet balances safely.

12. WALLET AND DEPOSIT SYSTEM

Create a wallet and deposit-request system.

Wallet features:

* Current balance.
* Deposit history.
* Purchase deductions.
* Refund credits.
* Transaction history.

Deposit request fields:

* Amount.
* Payment reference.
* Submission date.
* Status.
* Administrator review notes.

Deposit statuses:

* Pending.
* Approved.
* Rejected.

If manual bank or UPI verification is used:

* Display legitimate payment instructions.
* Require a transaction reference.
* Allow the administrator to review the request.
* Credit the wallet only after independent verification.
* Record the approving administrator and audit event.

Never credit a wallet merely because a user uploads a screenshot.

For automated payments, use a legitimate payment gateway and verify signed server-to-server webhooks.

Do not store UPI PINs, card security codes, or banking passwords.

13. ADMIN PANEL

Create a separate, secure administrator dashboard.

Suggested route:

/admin

Protect every administrator endpoint on the server. Hiding the admin link is not sufficient.

Create the initial administrator through a secure, one-time setup process or a controlled database seed.

Do not create a public admin registration form.

Admin sidebar:

* Overview.
* Users.
* Resellers.
* Membership Plans.
* Products.
* Key Inventory.
* Orders.
* Payments.
* Deposit Requests.
* Wallet Transactions.
* Pricing Rules.
* Support Tickets.
* Announcements.
* Audit Logs.
* Security Settings.
* Logout.

Admin dashboard statistics:

* Total registered users.
* Active resellers.
* Active memberships.
* Total confirmed orders.
* Confirmed revenue.
* Pending deposit requests.
* Available key inventory.

Only calculate statistics from actual database records.

Admin actions:

* Search and filter users.
* Suspend or reactivate accounts.
* Approve or reject reseller applications when manual approval is enabled.
* Manage reseller memberships.
* Create and edit products.
* Manage authorized key inventory.
* Set wholesale and retail prices.
* Review orders.
* Verify deposit requests.
* Review transactions.
* Manage support tickets.
* Review audit logs.

Require additional confirmation for sensitive administrative actions.

Record important actions with actor ID, timestamp, action type, and relevant resource ID.

Never log passwords, session cookies, payment secrets, or complete license keys.

14. DATABASE DESIGN

Create migrations and relationships for:

* users
* user_sessions
* email_verification_tokens
* password_reset_tokens
* reseller_membership_plans
* reseller_memberships
* products
* digital_keys
* orders
* order_items
* payments
* wallet_accounts
* wallet_transactions
* deposit_requests
* reseller_pricing
* support_tickets
* support_messages
* announcements
* audit_logs

Use:

* Primary keys.
* Foreign keys.
* Unique constraints.
* Appropriate indexes.
* Decimal or integer minor units for money.
* UTC timestamps.
* Database transactions for financial operations.

Never store monetary amounts as floating-point values.

15. SECURITY REQUIREMENTS

Implement:

* Server-side role checks.
* Secure session management.
* Password hashing using Argon2id.
* Input validation.
* Parameterized SQL queries.
* CSRF protection where applicable.
* Rate limiting.
* Login attempt throttling.
* Secure HTTP headers.
* CORS restrictions.
* CAPTCHA server verification.
* Secret management through environment variables.
* Payment webhook signature verification.
* Audit logging.
* Secure database migrations.
* Least-privilege database access.

Prevent:

* Privilege escalation.
* IDOR vulnerabilities.
* Unauthorized key access.
* Duplicate wallet credits.
* Double spending.
* Duplicate key assignments.
* Forged payment notifications.
* SQL injection.
* XSS.
* Session fixation.

Do not claim that the platform is production-ready until these controls have been tested.

16. RESPONSIVE DESIGN

The entire application must work on:

* Mobile phones.
* Tablets.
* Laptops.
* Desktop monitors.

Prioritize a polished mobile experience.

Create responsive tables, mobile sidebar navigation, accessible forms, clear error messages, and touch-friendly buttons.

17. TESTING

Write automated tests for:

* Registration and login.
* Password reset.
* CAPTCHA verification.
* Role permissions.
* Reseller membership activation.
* Membership expiry.
* Product pricing.
* Wallet deductions.
* Payment webhook verification.
* Duplicate payment notifications.
* Concurrent key purchases.
* Unauthorized key access.
* Admin-only operations.

Test both successful and failed transactions.

18. DEVELOPMENT WORKFLOW

Build the project in phases.

Phase 1:

* Project setup.
* Design system.
* Public homepage.
* Login and registration interfaces.
* Responsive navigation.

Phase 2:

* Backend API.
* PostgreSQL schema.
* Authentication.
* Secure sessions.
* CAPTCHA.

Phase 3:

* Customer dashboard.
* Product marketplace.
* Digital key inventory.
* Purchase workflow.

Phase 4:

* Reseller memberships.
* Wholesale pricing.
* Selling-price configuration.
* Reseller dashboard.

Phase 5:

* Wallet.
* Deposit requests.
* Payment verification.

Phase 6:

* Administrator dashboard.
* User management.
* Product management.
* Key inventory management.
* Orders and transactions.

Phase 7:

* Automated tests.
* Security testing.
* Accessibility checks.
* Deployment.

At the end of each phase:

* Run the project.
* Fix compilation errors.
* Test implemented features.
* Document any required environment variables.
* List unfinished functionality.

19. FINAL DELIVERABLES

Provide:

* Complete source code.
* Clear folder structure.
* Database migrations.
* Environment variable example file without real secrets.
* Seed or one-time setup instructions.
* Automated tests.
* Local development instructions.
* Deployment instructions.
* Administrator setup instructions.
* Backup and recovery guidance.

Never hardcode real credentials.

Do not use fake payment confirmations, fake balances, fake purchases, or fabricated revenue.

If an external service has not been configured, display a clear setup message rather than pretending that the feature works.

The final result must be a polished, responsive gaming marketplace with a public website, customer dashboard, reseller dashboard, and secure administrator panel.

Start by generating the project structure and design system, then implement the application in the phases described above.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/4f92bc76-4ecc-4c87-ad35-0d8d6781f802).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
