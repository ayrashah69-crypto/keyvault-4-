create extension if not exists pgcrypto;

create type public.app_role as enum ('customer','reseller','admin');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "own profile" on public.profiles for select to authenticated using (id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "own roles" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  resource_type text,
  resource_id text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.audit_logs (created_at desc);
grant select on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
create policy "admin read audit" on public.audit_logs for select to authenticated using (public.has_role(auth.uid(),'admin'));

create or replace function public.write_audit(_actor uuid, _action text, _type text, _id text, _meta jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs(actor_id, action, resource_type, resource_id, meta) values (_actor,_action,_type,_id,coalesce(_meta,'{}'));
$$;
revoke execute on function public.write_audit(uuid,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.write_audit(uuid,text,text,text,jsonb) to service_role;

create table public.wallet_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance_paise bigint not null default 0 check (balance_paise >= 0),
  updated_at timestamptz not null default now()
);
grant select on public.wallet_accounts to authenticated;
grant all on public.wallet_accounts to service_role;
alter table public.wallet_accounts enable row level security;
create policy "own wallet" on public.wallet_accounts for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create table public.wallet_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_paise bigint not null,
  type text not null check (type in ('deposit','purchase','refund','adjustment','membership')),
  reference_id text,
  balance_after_paise bigint not null,
  created_at timestamptz not null default now(),
  unique (type, reference_id)
);
create index on public.wallet_transactions (user_id, created_at desc);
grant select on public.wallet_transactions to authenticated;
grant all on public.wallet_transactions to service_role;
alter table public.wallet_transactions enable row level security;
create policy "own wallet tx" on public.wallet_transactions for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare uname text;
begin
  uname := lower(coalesce(new.raw_user_meta_data->>'username', ''));
  if uname !~ '^[a-z0-9_]{3,24}$' or exists (select 1 from public.profiles where username = uname) then
    uname := 'user_' || substr(replace(new.id::text,'-',''),1,10);
  end if;
  insert into public.profiles(id, username) values (new.id, uname);
  insert into public.user_roles(user_id, role) values (new.id, 'customer');
  insert into public.wallet_accounts(user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  price_paise bigint not null check (price_paise >= 0),
  duration_days int not null default 30 check (duration_days > 0),
  discount_bps int not null default 0 check (discount_bps between 0 and 9000),
  max_bulk_qty int not null default 10 check (max_bulk_qty > 0),
  benefits text[] not null default '{}',
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select on public.membership_plans to anon, authenticated;
grant all on public.membership_plans to service_role;
alter table public.membership_plans enable row level security;
create policy "public plans" on public.membership_plans for select to anon, authenticated using (active or public.has_role(auth.uid(),'admin'));
insert into public.membership_plans(name, price_paise, duration_days, discount_bps, max_bulk_qty, benefits, sort_order) values
 ('Basic', 29900, 30, 0, 10, array['Wholesale pricing','Set your own selling price'], 1),
 ('Silver', 49900, 30, 300, 25, array['Wholesale pricing + 3% off','Bulk orders up to 25'], 2),
 ('Gold', 79900, 30, 600, 50, array['Wholesale pricing + 6% off','Bulk orders up to 50','Priority support'], 3),
 ('Premium', 99900, 30, 1000, 100, array['Wholesale pricing + 10% off','Bulk orders up to 100','Priority support'], 4);

create table public.reseller_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.membership_plans(id),
  status text not null default 'pending' check (status in ('pending','active','rejected','suspended','revoked','expired')),
  price_paise bigint not null,
  payment_reference text,
  starts_at timestamptz,
  expires_at timestamptz,
  reviewed_by uuid,
  review_note text,
  created_at timestamptz not null default now()
);
create unique index one_open_membership on public.reseller_memberships(user_id) where status in ('pending','active');
grant select on public.reseller_memberships to authenticated;
grant all on public.reseller_memberships to service_role;
alter table public.reseller_memberships enable row level security;
create policy "own memberships" on public.reseller_memberships for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create or replace function public.active_membership(_user uuid)
returns public.reseller_memberships language sql stable security definer set search_path = public as $$
  select * from public.reseller_memberships where user_id = _user and status='active' and expires_at > now() limit 1
$$;
revoke execute on function public.active_membership(uuid) from public, anon, authenticated;
grant execute on function public.active_membership(uuid) to service_role;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  description text not null default '',
  category text not null default 'General',
  image_url text,
  retail_paise bigint not null check (retail_paise > 0),
  wholesale_paise bigint not null check (wholesale_paise > 0),
  min_resale_paise bigint,
  max_resale_paise bigint,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (wholesale_paise <= retail_paise),
  check (min_resale_paise is null or min_resale_paise >= wholesale_paise),
  check (max_resale_paise is null or min_resale_paise is null or max_resale_paise >= min_resale_paise)
);
grant select (id,name,slug,description,category,image_url,retail_paise,active,created_at) on public.products to anon, authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
create policy "public products" on public.products for select to anon, authenticated using (active or public.has_role(auth.uid(),'admin'));

create table public.digital_keys (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  key_ciphertext text not null,
  key_hash text not null unique,
  key_hint text not null,
  status text not null default 'available' check (status in ('available','reserved','sold','revoked')),
  sold_to uuid,
  sold_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.digital_keys (product_id, status);
grant all on public.digital_keys to service_role;
alter table public.digital_keys enable row level security;

create or replace function public.product_stock()
returns table(product_id uuid, available bigint) language sql stable security definer set search_path = public as $$
  select product_id, count(*) from public.digital_keys where status='available' group by product_id
$$;
grant execute on function public.product_stock() to anon, authenticated, service_role;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('retail','wholesale')),
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  total_paise bigint not null check (total_paise >= 0),
  payment_method text not null default 'wallet',
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index on public.orders (user_id, created_at desc);
grant select on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "own orders" on public.orders for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  key_id uuid unique references public.digital_keys(id),
  unit_paise bigint not null,
  created_at timestamptz not null default now()
);
create index on public.order_items(order_id);
grant select on public.order_items to authenticated;
grant all on public.order_items to service_role;
alter table public.order_items enable row level security;
create policy "own order items" on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.has_role(auth.uid(),'admin'))));

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  purpose text not null check (purpose in ('deposit','membership','order')),
  purpose_id text,
  provider text not null,
  provider_ref text not null,
  amount_paise bigint not null check (amount_paise >= 0),
  status text not null default 'pending' check (status in ('pending','succeeded','failed','refunded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
grant select on public.payments to authenticated;
grant all on public.payments to service_role;
alter table public.payments enable row level security;
create policy "own payments" on public.payments for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create table public.deposit_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_paise bigint not null check (amount_paise between 1000 and 10000000),
  reference text not null check (length(reference) between 6 and 64),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reference)
);
grant select on public.deposit_requests to authenticated;
grant all on public.deposit_requests to service_role;
alter table public.deposit_requests enable row level security;
create policy "own deposits" on public.deposit_requests for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create table public.reseller_pricing (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  selling_paise bigint not null check (selling_paise > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
grant select on public.reseller_pricing to authenticated;
grant all on public.reseller_pricing to service_role;
alter table public.reseller_pricing enable row level security;
create policy "own pricing" on public.reseller_pricing for select to authenticated using (user_id = auth.uid());

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (length(subject) between 3 and 140),
  status text not null default 'open' check (status in ('open','answered','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid not null,
  is_staff boolean not null default false,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
grant select on public.support_tickets, public.support_messages to authenticated;
grant all on public.support_tickets, public.support_messages to service_role;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
create policy "own tickets" on public.support_tickets for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "own messages" on public.support_messages for select to authenticated using (
  exists (select 1 from public.support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or public.has_role(auth.uid(),'admin'))));

create table public.rate_limits (
  bucket text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 0
);
grant all on public.rate_limits to service_role;
alter table public.rate_limits enable row level security;

create or replace function public.hit_rate_limit(_bucket text, _max int, _window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare r public.rate_limits;
begin
  insert into public.rate_limits(bucket) values (_bucket) on conflict (bucket) do nothing;
  select * into r from public.rate_limits where bucket = _bucket for update;
  if r.window_start < now() - make_interval(secs => _window_seconds) then
    update public.rate_limits set window_start = now(), hits = 1 where bucket = _bucket;
    return true;
  end if;
  if r.hits >= _max then return false; end if;
  update public.rate_limits set hits = hits + 1 where bucket = _bucket;
  return true;
end $$;
revoke execute on function public.hit_rate_limit(text,int,int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text,int,int) to service_role;

create or replace function public.purchase_keys(_user uuid, _product uuid, _qty int, _idem text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  existing uuid; p public.products; m public.reseller_memberships; plan public.membership_plans;
  unit bigint; total bigint; chan text; bal bigint; oid uuid; k record; got int := 0; maxq int := 1;
begin
  select id into existing from public.orders where user_id=_user and idempotency_key=_idem;
  if existing is not null then return existing; end if;

  if not exists (select 1 from public.profiles where id=_user and status='active') then raise exception 'ACCOUNT_SUSPENDED'; end if;
  select * into p from public.products where id=_product and active;
  if not found then raise exception 'PRODUCT_UNAVAILABLE'; end if;

  m := public.active_membership(_user);
  if m.id is not null and public.has_role(_user,'reseller') then
    select * into plan from public.membership_plans where id = m.plan_id;
    chan := 'wholesale'; maxq := plan.max_bulk_qty;
    unit := p.wholesale_paise - (p.wholesale_paise * plan.discount_bps / 10000);
  else
    chan := 'retail'; unit := p.retail_paise;
  end if;
  if _qty < 1 or _qty > maxq then raise exception 'QTY_NOT_ALLOWED'; end if;
  total := unit * _qty;

  select balance_paise into bal from public.wallet_accounts where user_id=_user for update;
  if bal is null or bal < total then raise exception 'INSUFFICIENT_BALANCE'; end if;

  insert into public.orders(user_id, channel, status, total_paise, idempotency_key)
    values (_user, chan, 'pending', total, _idem) returning id into oid;

  for k in select id from public.digital_keys where product_id=_product and status='available'
           order by created_at limit _qty for update skip locked loop
    update public.digital_keys set status='sold', sold_to=_user, sold_at=now() where id=k.id;
    insert into public.order_items(order_id, product_id, key_id, unit_paise) values (oid, _product, k.id, unit);
    got := got + 1;
  end loop;
  if got < _qty then raise exception 'OUT_OF_STOCK'; end if;

  update public.wallet_accounts set balance_paise = balance_paise - total, updated_at=now() where user_id=_user returning balance_paise into bal;
  insert into public.wallet_transactions(user_id, amount_paise, type, reference_id, balance_after_paise)
    values (_user, -total, 'purchase', oid::text, bal);
  update public.orders set status='paid' where id=oid;
  perform public.write_audit(_user, 'order.paid', 'order', oid::text, jsonb_build_object('product', _product, 'qty', _qty, 'total', total));
  return oid;
end $$;
revoke execute on function public.purchase_keys(uuid,uuid,int,text) from public, anon, authenticated;
grant execute on function public.purchase_keys(uuid,uuid,int,text) to service_role;

create or replace function public.admin_review_deposit(_admin uuid, _id uuid, _approve boolean, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare d public.deposit_requests; bal bigint;
begin
  if not public.has_role(_admin,'admin') then raise exception 'FORBIDDEN'; end if;
  select * into d from public.deposit_requests where id=_id for update;
  if not found or d.status <> 'pending' then raise exception 'NOT_PENDING'; end if;
  update public.deposit_requests set status = case when _approve then 'approved' else 'rejected' end,
    admin_note=_note, reviewed_by=_admin, reviewed_at=now() where id=_id;
  if _approve then
    update public.wallet_accounts set balance_paise = balance_paise + d.amount_paise, updated_at=now()
      where user_id=d.user_id returning balance_paise into bal;
    insert into public.wallet_transactions(user_id, amount_paise, type, reference_id, balance_after_paise)
      values (d.user_id, d.amount_paise, 'deposit', d.id::text, bal);
  end if;
  perform public.write_audit(_admin, case when _approve then 'deposit.approved' else 'deposit.rejected' end, 'deposit', _id::text, jsonb_build_object('amount', d.amount_paise));
end $$;
revoke execute on function public.admin_review_deposit(uuid,uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.admin_review_deposit(uuid,uuid,boolean,text) to service_role;

create or replace function public.admin_review_membership(_admin uuid, _id uuid, _action text, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.reseller_memberships; plan public.membership_plans;
begin
  if not public.has_role(_admin,'admin') then raise exception 'FORBIDDEN'; end if;
  select * into r from public.reseller_memberships where id=_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into plan from public.membership_plans where id=r.plan_id;
  if _action = 'approve' then
    if r.status <> 'pending' then raise exception 'NOT_PENDING'; end if;
    update public.reseller_memberships set status='active', starts_at=now(), expires_at=now()+make_interval(days=>plan.duration_days),
      reviewed_by=_admin, review_note=_note where id=_id;
    insert into public.user_roles(user_id, role) values (r.user_id,'reseller') on conflict do nothing;
  elsif _action = 'reject' then
    if r.status <> 'pending' then raise exception 'NOT_PENDING'; end if;
    update public.reseller_memberships set status='rejected', reviewed_by=_admin, review_note=_note where id=_id;
  elsif _action in ('suspend','revoke') then
    update public.reseller_memberships set status = case when _action='suspend' then 'suspended' else 'revoked' end,
      reviewed_by=_admin, review_note=_note where id=_id;
    delete from public.user_roles where user_id=r.user_id and role='reseller';
  else raise exception 'BAD_ACTION'; end if;
  perform public.write_audit(_admin, 'membership.'||_action, 'membership', _id::text, jsonb_build_object('user', r.user_id));
end $$;
revoke execute on function public.admin_review_membership(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.admin_review_membership(uuid,uuid,text,text) to service_role;

create or replace function public.claim_first_admin(_user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(4242);
  if exists (select 1 from public.user_roles where role='admin') then return false; end if;
  insert into public.user_roles(user_id, role) values (_user,'admin');
  perform public.write_audit(_user,'admin.bootstrap','user',_user::text,'{}');
  return true;
end $$;
revoke execute on function public.claim_first_admin(uuid) from public, anon, authenticated;
grant execute on function public.claim_first_admin(uuid) to service_role;

create or replace function public.admin_refund_order(_admin uuid, _order uuid, _note text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders; bal bigint;
begin
  if not public.has_role(_admin,'admin') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=_order for update;
  if not found or o.status <> 'paid' then raise exception 'NOT_PENDING'; end if;
  update public.orders set status='refunded' where id=_order;
  update public.digital_keys set status='revoked' where id in (select key_id from public.order_items where order_id=_order);
  update public.wallet_accounts set balance_paise = balance_paise + o.total_paise, updated_at=now()
    where user_id=o.user_id returning balance_paise into bal;
  insert into public.wallet_transactions(user_id, amount_paise, type, reference_id, balance_after_paise)
    values (o.user_id, o.total_paise, 'refund', _order::text, bal);
  perform public.write_audit(_admin,'order.refunded','order',_order::text, jsonb_build_object('total',o.total_paise,'note',_note));
end $$;
revoke execute on function public.admin_refund_order(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.admin_refund_order(uuid,uuid,text) to service_role;