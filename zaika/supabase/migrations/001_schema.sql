-- Zaika schema. Run migrations in order in the Supabase SQL editor (or `supabase db push`).
-- Money columns are numeric(10,2) in rupees. Timestamps are timestamptz.

create schema if not exists private;

-- ───────────── enums ─────────────
create type public.app_role        as enum ('admin', 'manager', 'waiter', 'kitchen');
create type public.table_status    as enum ('available', 'occupied', 'ordering', 'bill', 'cleaning');
create type public.order_status    as enum ('pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled');
create type public.kitchen_station as enum ('tandoor', 'curry', 'drinks', 'desserts');
create type public.kitchen_status  as enum ('pending', 'preparing', 'ready');
create type public.request_type    as enum ('waiter', 'water', 'napkins', 'bill');
create type public.request_status  as enum ('open', 'acknowledged', 'resolved');
create type public.bill_status     as enum ('open', 'paid', 'void');
create type public.payment_method  as enum ('cash', 'card', 'upi');
create type public.payment_status  as enum ('pending', 'succeeded', 'failed', 'refunded');

create function private.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ───────────── restaurants / people ─────────────
create table public.restaurants (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  city        text,
  currency    char(3) not null default 'INR',
  cgst_rate   numeric(5,4) not null default 0.025 check (cgst_rate between 0 and 0.5),
  sgst_rate   numeric(5,4) not null default 0.025 check (sgst_rate between 0 and 0.5),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (char_length(full_name) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.staff (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  role          public.app_role not null,
  station       public.kitchen_station,          -- kitchen staff only; null = sees all stations
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, restaurant_id),
  check (station is null or role = 'kitchen')
);
create index staff_restaurant_idx on public.staff (restaurant_id);

-- ───────────── floor ─────────────
create table public.restaurant_tables (
  id                 uuid primary key default gen_random_uuid(),
  restaurant_id      uuid not null references public.restaurants (id) on delete cascade,
  number             integer not null check (number between 1 and 999),
  capacity           integer not null check (capacity between 1 and 20),
  status             public.table_status not null default 'available',
  pos_x              numeric(5,2) not null default 50 check (pos_x between 0 and 100),
  pos_y              numeric(5,2) not null default 50 check (pos_y between 0 and 100),
  -- 244 random bits from the database CSPRNG. Anyone holding the token can open this table's session.
  qr_token           text not null unique
                       default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  session_started_at timestamptz,                -- start of the current guest session
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (restaurant_id, number),
  unique (restaurant_id, id)
);

-- ───────────── menu ─────────────
create table public.menu_categories (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (restaurant_id, name),
  unique (restaurant_id, id)
);

create table public.menu_items (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  category_id   uuid not null,
  name          text not null check (char_length(name) between 1 and 100),
  description   text check (char_length(description) <= 500),
  price         numeric(10,2) not null check (price >= 0),
  image_url     text,
  is_veg        boolean not null default true,
  is_available  boolean not null default true,
  station       public.kitchen_station not null default 'curry',
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (restaurant_id, category_id) references public.menu_categories (restaurant_id, id) on delete restrict
);
create index menu_items_restaurant_category_idx on public.menu_items (restaurant_id, category_id);

-- ───────────── billing (created before orders so orders can reference bills) ─────────────
create table public.bills (
  id            uuid primary key default gen_random_uuid(),
  bill_number   bigint generated always as identity,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id      uuid,
  table_number  integer not null,
  subtotal      numeric(10,2) not null check (subtotal >= 0),
  cgst          numeric(10,2) not null default 0 check (cgst >= 0),
  sgst          numeric(10,2) not null default 0 check (sgst >= 0),
  discount      numeric(10,2) not null default 0 check (discount >= 0),
  total_amount  numeric(10,2) not null check (total_amount >= 0),
  status        public.bill_status not null default 'open',
  paid_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (restaurant_id, id),
  foreign key (restaurant_id, table_id) references public.restaurant_tables (restaurant_id, id) on delete set null (table_id),
  check (discount <= subtotal),
  check ((status = 'paid') = (paid_at is not null))
);
create unique index bills_one_open_per_table_idx on public.bills (table_id) where status = 'open';
create index bills_restaurant_created_idx on public.bills (restaurant_id, created_at desc);

create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  restaurant_id       uuid not null,
  bill_id             uuid not null,
  method              public.payment_method not null,
  amount              numeric(10,2) not null check (amount > 0),
  status              public.payment_status not null default 'pending',
  provider            text,
  provider_order_id   text,
  provider_payment_id text,
  verified_at         timestamptz,
  recorded_by         uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (restaurant_id, bill_id) references public.bills (restaurant_id, id) on delete restrict,
  -- A card or UPI payment can only be "succeeded" after the backend verified it with the gateway.
  constraint payments_verified_check check (status <> 'succeeded' or method = 'cash' or verified_at is not null)
);
create unique index payments_provider_payment_uidx on public.payments (provider, provider_payment_id) where provider_payment_id is not null;
create index payments_bill_idx on public.payments (bill_id);

-- ───────────── orders ─────────────
create table public.orders (
  id            uuid primary key default gen_random_uuid(),
  order_number  bigint generated always as identity,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id      uuid,
  table_number  integer not null,                 -- snapshot, survives table deletion
  bill_id       uuid,
  status        public.order_status not null default 'pending',
  subtotal      numeric(10,2) not null check (subtotal >= 0),
  cgst          numeric(10,2) not null default 0 check (cgst >= 0),
  sgst          numeric(10,2) not null default 0 check (sgst >= 0),
  total_amount  numeric(10,2) not null check (total_amount >= 0),
  notes         text check (char_length(notes) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (restaurant_id, id),
  foreign key (restaurant_id, table_id) references public.restaurant_tables (restaurant_id, id) on delete set null (table_id),
  foreign key (restaurant_id, bill_id)  references public.bills (restaurant_id, id) on delete set null (bill_id)
);
create index orders_restaurant_status_idx on public.orders (restaurant_id, status, created_at desc);
create index orders_table_created_idx     on public.orders (table_id, created_at desc);
create index orders_bill_idx              on public.orders (bill_id);

create table public.order_items (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null,
  restaurant_id  uuid not null,
  menu_item_id   uuid references public.menu_items (id) on delete set null,
  item_name      text not null,                   -- snapshots keep history stable if the menu changes
  station        public.kitchen_station not null,
  unit_price     numeric(10,2) not null check (unit_price >= 0),
  quantity       integer not null check (quantity between 1 and 50),
  line_total     numeric(10,2) generated always as (unit_price * quantity) stored,
  kitchen_status public.kitchen_status not null default 'pending',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (restaurant_id, order_id) references public.orders (restaurant_id, id) on delete cascade
);
create index order_items_order_idx   on public.order_items (order_id);
create index order_items_station_idx on public.order_items (restaurant_id, station, kitchen_status);

create table public.waiter_requests (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  table_id      uuid,
  table_number  integer not null,
  type          public.request_type not null,
  status        public.request_status not null default 'open',
  note          text check (char_length(note) <= 200),
  resolved_by   uuid references public.profiles (id) on delete set null,
  resolved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (restaurant_id, table_id) references public.restaurant_tables (restaurant_id, id) on delete set null (table_id)
);
create index waiter_requests_open_idx on public.waiter_requests (restaurant_id, status, created_at desc);
create index waiter_requests_table_idx on public.waiter_requests (table_id, type, status);

-- ───────────── updated_at triggers ─────────────
do $$
declare t text;
begin
  foreach t in array array['restaurants','profiles','staff','restaurant_tables','menu_categories','menu_items',
                           'bills','payments','orders','order_items','waiter_requests']
  loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function private.set_updated_at()', t);
  end loop;
end $$;

-- ───────────── new auth user → profile ─────────────
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120), ''));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ───────────── realtime ─────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.orders, public.order_items, public.waiter_requests,
      public.restaurant_tables, public.bills, public.payments;
  end if;
end $$;
