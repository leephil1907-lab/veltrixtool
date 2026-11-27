-- VELTRIX production PostgreSQL schema (Render-managed PostgreSQL).
create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  display_name text,
  disabled_at timestamptz,
  email_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_email_lowercase check (email = lower(email))
);
create table if not exists profiles (
  user_id uuid primary key references users(id) on delete cascade,
  username text unique,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists user_roles (
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('customer','admin')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash char(64) not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_user_idx on sessions(user_id);
create index if not exists sessions_expiry_idx on sessions(expires_at);

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  summary text not null,
  description text,
  status text not null default 'draft' check (status in ('draft','active','archived')),
  price_minor bigint not null check (price_minor >= 0),
  currency char(3) not null default 'USD',
  cover_image_path text,
  delivery_kind text not null default 'download' check (delivery_kind in ('download','service','license')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists product_versions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  version_label text not null,
  storage_path text not null,
  release_notes text,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  unique(product_id,version_label)
);
create unique index if not exists one_current_product_version on product_versions(product_id) where is_current;

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','paid','fulfilled','cancelled','refunded')),
  currency char(3) not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  product_name_snapshot text not null,
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now()
);
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete restrict,
  user_id uuid not null references users(id) on delete restrict,
  provider text not null,
  provider_reference text not null,
  status text not null default 'initiated' check (status in ('initiated','pending','succeeded','failed','refunded')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique(provider,provider_reference)
);
create table if not exists wallet_accounts (
  user_id uuid primary key references users(id) on delete restrict,
  currency char(3) not null default 'USD',
  created_at timestamptz not null default now()
);
create table if not exists wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete restrict,
  amount_minor bigint not null check (amount_minor <> 0),
  currency char(3) not null,
  entry_type text not null check (entry_type in ('credit','debit','adjustment','refund')),
  reference text not null unique,
  description text,
  created_at timestamptz not null default now()
);
create table if not exists entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete restrict,
  product_id uuid not null references products(id) on delete restrict,
  order_item_id uuid references order_items(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique(user_id,product_id,order_item_id)
);
create table if not exists download_events (
  id uuid primary key default gen_random_uuid(),
  entitlement_id uuid not null references entitlements(id) on delete restrict,
  user_id uuid not null references users(id) on delete restrict,
  product_version_id uuid references product_versions(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete restrict,
  subject text not null,
  status text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id) on delete cascade,
  sender_id uuid not null references users(id) on delete restrict,
  body text not null,
  created_at timestamptz not null default now()
);
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists products_catalogue_idx on products(status,category_id,created_at desc);
create index if not exists orders_user_created_idx on orders(user_id,created_at desc);
create index if not exists payments_user_created_idx on payments(user_id,created_at desc);
create index if not exists wallet_transactions_user_created_idx on wallet_transactions(user_id,created_at desc);
create index if not exists entitlements_user_idx on entitlements(user_id,granted_at desc);
create index if not exists tickets_user_updated_idx on support_tickets(user_id,updated_at desc);
create index if not exists notifications_user_created_idx on notifications(user_id,created_at desc);
