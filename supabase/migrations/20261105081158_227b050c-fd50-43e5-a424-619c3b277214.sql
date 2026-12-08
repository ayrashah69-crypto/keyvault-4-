-- Phase 6-8: Razorpay payments, wallet-paid memberships, membership expiry

alter table public.payments
  add column if not exists provider_payment_id text,
  add column if not exists failure_reason text,
  add column if not exists wallet_tx_id bigint references public.wallet_transactions(id);
create unique index if not exists payments_provider_payment_uniq on public.payments(provider, provider_payment_id) where provider_payment_id is not null;
create index if not exists payments_user_created on public.payments(user_id, created_at desc);

create table public.payment_events (
  id text primary key,
  provider text not null,
  event_type text not null,
  received_at timestamptz not null default now()
);
grant all on public.payment_events to service_role;
alter table public.payment_events enable row level security;

-- Credit a verified Razorpay deposit exactly once.
create or replace function public.settle_razorpay_payment(_order_ref text, _payment_id text, _amount bigint)
returns text language plpgsql security definer set search_path = public as $$
declare p public.payments; bal bigint; txid bigint;
begin
  select * into p from public.payments where provider='razorpay' and provider_ref=_order_ref for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if p.status = 'succeeded' then return 'already'; end if;
  if p.status = 'refunded' then raise exception 'PAYMENT_REFUNDED'; end if;
  if p.amount_paise <> _amount then raise exception 'AMOUNT_MISMATCH'; end if;
  if p.purpose <> 'deposit' or p.user_id is null then raise exception 'UNSUPPORTED_PURPOSE'; end if;
  update public.wallet_accounts set balance_paise = balance_paise + p.amount_paise, updated_at=now()
    where user_id=p.user_id returning balance_paise into bal;
  if bal is null then raise exception 'WALLET_NOT_FOUND'; end if;
  insert into public.wallet_transactions(user_id, amount_paise, type, reference_id, balance_after_paise)
    values (p.user_id, p.amount_paise, 'deposit', 'rzp:'||_order_ref, bal) returning id into txid;
  update public.payments set status='succeeded', provider_payment_id=_payment_id, failure_reason=null,
    wallet_tx_id=txid, updated_at=now() where id=p.id;
  perform public.write_audit(p.user_id, 'payment.succeeded', 'payment', p.id::text,
    jsonb_build_object('amount', p.amount_paise, 'order', _order_ref, 'payment', _payment_id));
  return 'credited';
end $$;
revoke execute on function public.settle_razorpay_payment(text,text,bigint) from public, anon, authenticated;
grant execute on function public.settle_razorpay_payment(text,text,bigint) to service_role;

-- Record a failed attempt; never downgrades a succeeded payment.
create or replace function public.fail_razorpay_payment(_order_ref text, _payment_id text, _reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.payments set status='failed', provider_payment_id=coalesce(_payment_id, provider_payment_id),
    failure_reason=left(coalesce(_reason,'Payment failed'), 300), updated_at=now()
  where provider='razorpay' and provider_ref=_order_ref and status in ('pending','failed');
end $$;
revoke execute on function public.fail_razorpay_payment(text,text,text) from public, anon, authenticated;
grant execute on function public.fail_razorpay_payment(text,text,text) to service_role;

-- Mark lapsed memberships expired and drop the reseller role when nothing is active.
create or replace function public.expire_user_memberships(_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.reseller_memberships set status='expired'
    where user_id=_user and status='active' and expires_at <= now();
  if not exists (select 1 from public.reseller_memberships where user_id=_user and status='active' and expires_at > now()) then
    delete from public.user_roles where user_id=_user and role='reseller';
  end if;
end $$;
revoke execute on function public.expire_user_memberships(uuid) from public, anon, authenticated;
grant execute on function public.expire_user_memberships(uuid) to service_role;

-- Buy or renew a reseller membership from the wallet, atomically and idempotently.
create or replace function public.buy_membership_with_wallet(_user uuid, _plan uuid, _idem text)
returns uuid language plpgsql security definer set search_path = public as $$
declare pl public.membership_plans; m public.reseller_memberships; bal bigint; mid uuid; ref text := 'mem:'||_idem;
begin
  if exists (select 1 from public.wallet_transactions where type='membership' and reference_id=ref and user_id=_user) then
    select id into mid from public.reseller_memberships where user_id=_user and status='active' order by created_at desc limit 1;
    return mid;
  end if;
  if not exists (select 1 from public.profiles where id=_user and status='active') then raise exception 'ACCOUNT_SUSPENDED'; end if;
  select * into pl from public.membership_plans where id=_plan and active;
  if not found then raise exception 'PLAN_UNAVAILABLE'; end if;
  perform public.expire_user_memberships(_user);
  if exists (select 1 from public.reseller_memberships where user_id=_user and status='pending') then raise exception 'PENDING_APPLICATION'; end if;

  select balance_paise into bal from public.wallet_accounts where user_id=_user for update;
  if bal is null or bal < pl.price_paise then raise exception 'INSUFFICIENT_BALANCE'; end if;
  update public.wallet_accounts set balance_paise = balance_paise - pl.price_paise, updated_at=now()
    where user_id=_user returning balance_paise into bal;
  insert into public.wallet_transactions(user_id, amount_paise, type, reference_id, balance_after_paise)
    values (_user, -pl.price_paise, 'membership', ref, bal);

  select * into m from public.reseller_memberships where user_id=_user and status='active' and expires_at > now() for update;
  if found then
    update public.reseller_memberships set plan_id=_plan, price_paise=pl.price_paise,
      expires_at = m.expires_at + make_interval(days=>pl.duration_days), payment_reference='wallet', review_note='Renewed from wallet'
      where id=m.id returning id into mid;
  else
    insert into public.reseller_memberships(user_id, plan_id, status, price_paise, payment_reference, starts_at, expires_at, review_note)
      values (_user, _plan, 'active', pl.price_paise, 'wallet', now(), now()+make_interval(days=>pl.duration_days), 'Paid from wallet')
      returning id into mid;
  end if;
  insert into public.user_roles(user_id, role) values (_user,'reseller') on conflict do nothing;
  perform public.write_audit(_user, 'membership.wallet_purchase', 'membership', mid::text,
    jsonb_build_object('plan', pl.name, 'amount', pl.price_paise, 'renewal', m.id is not null));
  return mid;
end $$;
revoke execute on function public.buy_membership_with_wallet(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.buy_membership_with_wallet(uuid,uuid,text) to service_role;