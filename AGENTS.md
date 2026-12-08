<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Server functions: always write `createServerFn(...).middleware(...).handler(...)` inline per export; never wrap createServerFn in a helper factory — the compiler only splits direct chains, so factory-built handlers ship to and run in the browser.
- Catalog RLS: keep separate anon (active only) and authenticated SELECT policies; anon cannot execute has_role.

- Database schema source of truth is `supabase/migrations/` (applied to the connected project); `src/lib/intended-database.types.ts` mirrors it for typing and must be kept in sync when migrations change.
- Wallet credits only happen inside security-definer SQL functions (settle_razorpay_payment, admin_review_deposit, buy_membership_with_wallet) with unique wallet_transactions(type, reference_id); never update balances from app code — guarantees exactly-once credits.
- Razorpay: never credit from the checkout callback alone; always re-confirm via reconcileOrder (Razorpay API) — signatures can be replayed, API status cannot.
