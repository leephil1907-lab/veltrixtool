-- Veltrix initial data model.
-- Apply only after selecting the correct Supabase organization/project.
create extension if not exists pgcrypto;

create type public.app_role as enum ('customer', 'admin');
create type public.product_status as enum ('draft', 'active', 'archived');
create type public.order_status as enum ('pending', 'paid', 'fulfilled', 'cancelled', 'refunded');
create type public.payment_status as enum ('initiated', 'pending', 'succeeded', 'failed', 'refunded');
create type public.ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  username text unique,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null default 'customer',
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  summary text not null,
  description text,
  status public.product_status not null default 'draft',
  price_minor bigint not null check (price_minor >= 0),
  currency char(3) not null default 'USD',
  cover_image_path text,
  delivery_kind text not null default 'download' check (delivery_kind in ('download','service','license')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_versions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  version_label text not null,
  storage_path text not null,
  release_notes text,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  unique (product_id, version_label)
);

create unique index one_current_product_version
  on public.product_versions(product_id) where is_current;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  status public.order_status not null default 'pending',
  currency char(3) not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name_snapshot text not null,
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  provider text not null,
  provider_reference text not null,
  status public.payment_status not null default 'initiated',
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_reference)
);

create table public.wallet_accounts (
  user_id uuid primary key references auth.users(id) on delete restrict,
  currency char(3) not null default 'USD',
  created_at timestamptz not null default now()
);

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  amount_minor bigint not null check (amount_minor <> 0),
  currency char(3) not null,
  entry_type text not null check (entry_type in ('credit','debit','adjustment','refund')),
  reference text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  order_item_id uuid references public.order_items(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, product_id, order_item_id)
);

create table public.download_events (
  id uuid primary key default gen_random_uuid(),
  entitlement_id uuid not null references public.entitlements(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  product_version_id uuid references public.product_versions(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  subject text not null,
  status public.ticket_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete restrict,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index products_catalogue_idx on public.products(status, category_id, created_at desc);
create index orders_user_created_idx on public.orders(user_id, created_at desc);
create index payments_user_created_idx on public.payments(user_id, created_at desc);
create index wallet_transactions_user_created_idx on public.wallet_transactions(user_id, created_at desc);
create index entitlements_user_idx on public.entitlements(user_id, granted_at desc);
create index tickets_user_updated_idx on public.support_tickets(user_id, updated_at desc);
create index notifications_user_created_idx on public.notifications(user_id, created_at desc);

create or replace function public.has_role(required_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = required_role
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  insert into public.user_roles (user_id, role) values (new.id, 'customer');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_versions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.wallet_accounts enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.entitlements enable row level security;
alter table public.download_events enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy "Users read own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.has_role('admin'));
create policy "Users update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "Users read own roles" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));

create policy "Visible categories are public" on public.categories for select to anon, authenticated
  using (is_visible or public.has_role('admin'));
create policy "Admins manage categories" on public.categories for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "Active products are public" on public.products for select to anon, authenticated
  using (status = 'active' or public.has_role('admin'));
create policy "Admins manage products" on public.products for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "Current versions of active products are public metadata" on public.product_versions for select to anon, authenticated
  using (
    (is_current and exists (select 1 from public.products p where p.id = product_id and p.status = 'active'))
    or public.has_role('admin')
  );
create policy "Admins manage product versions" on public.product_versions for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Customers read own orders" on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy "Admins manage orders" on public.orders for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "Customers read own order items" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())) or public.has_role('admin'));
create policy "Admins manage order items" on public.order_items for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Customers read own payments" on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy "Admins read payments" on public.payments for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "Customers read own wallet account" on public.wallet_accounts for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy "Customers read own wallet transactions" on public.wallet_transactions for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy "Admins read wallet transactions" on public.wallet_transactions for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Customers read own entitlements" on public.entitlements for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy "Admins manage entitlements" on public.entitlements for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "Customers read own download events" on public.download_events for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));

create policy "Customers read own tickets" on public.support_tickets for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy "Customers create own tickets" on public.support_tickets for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "Admins manage tickets" on public.support_tickets for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "Ticket participants read messages" on public.support_messages for select to authenticated
  using (
    exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid()))
    or public.has_role('admin')
  );
create policy "Ticket owners send messages" on public.support_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid()))
  );
create policy "Admins manage messages" on public.support_messages for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Users manage own notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role('admin'));
create policy "Users mark own notifications read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Admins read audit logs" on public.audit_logs for select to authenticated
  using (public.has_role('admin'));

-- No client INSERT/UPDATE/DELETE policies are intentionally provided for financial records.
-- Trusted Edge Functions / service-role workflows must verify payments and write ledger entries.
