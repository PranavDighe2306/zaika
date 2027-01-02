-- ===== 001_schema.sql =====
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

-- ===== 002_security.sql =====
-- Row Level Security, role helpers and integrity guards.

-- ───────────── helpers (private schema: not callable through the API) ─────────────
create function private.is_member(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.is_active);
$$;

create function private.has_role(rid uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.is_active and s.role = any (roles));
$$;

-- Kitchen staff see an item if they have no station filter, or the item belongs to their station.
create function private.kitchen_sees(rid uuid, item_station public.kitchen_station) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.is_active
      and s.role = 'kitchen' and (s.station is null or s.station = item_station));
$$;

create function private.shares_restaurant(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff a
    join public.staff b on b.restaurant_id = a.restaurant_id
    where a.user_id = other and b.user_id = (select auth.uid()) and b.is_active);
$$;

revoke all on schema private from public;
grant usage on schema private to authenticated, anon;
revoke execute on all functions in schema private from public;
grant execute on function private.is_member(uuid), private.has_role(uuid, public.app_role[]),
  private.kitchen_sees(uuid, public.kitchen_station), private.shares_restaurant(uuid) to authenticated;

-- ───────────── integrity guards ─────────────
-- auth.uid() is null for the SQL editor, migrations, the service role and the security-definer
-- customer functions, so those bypass the "who may edit what" checks. Signed-in staff do not.

create function private.guard_table_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not private.has_role(old.restaurant_id, array['admin','manager']::public.app_role[])
     and (new.restaurant_id, new.number, new.capacity, new.pos_x, new.pos_y, new.qr_token)
         is distinct from (old.restaurant_id, old.number, old.capacity, old.pos_x, old.pos_y, old.qr_token) then
    raise exception 'Only managers and admins can edit table details';
  end if;
  return new;
end $$;
create trigger guard_update before update on public.restaurant_tables
  for each row execute function private.guard_table_update();

create function private.guard_order_update() returns trigger
language plpgsql as $$
begin
  if (select auth.uid()) is not null and
     (new.restaurant_id, new.order_number, new.table_number, new.subtotal, new.cgst, new.sgst, new.total_amount)
       is distinct from
     (old.restaurant_id, old.order_number, old.table_number, old.subtotal, old.cgst, old.sgst, old.total_amount) then
    raise exception 'Order amounts cannot be changed';
  end if;
  if new.table_id is distinct from old.table_id and new.table_id is not null then
    raise exception 'An order cannot be moved to another table';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'pending'   and new.status in ('accepted','preparing','cancelled')) or
       (old.status = 'accepted'  and new.status in ('preparing','cancelled')) or
       (old.status = 'preparing' and new.status in ('ready','cancelled')) or
       (old.status = 'ready'     and new.status = 'served') or
       (old.status = 'served'    and new.status = 'completed')) then
    raise exception 'Invalid order status change: % to %', old.status, new.status;
  end if;
  return new;
end $$;
create trigger guard_update before update on public.orders
  for each row execute function private.guard_order_update();

create function private.guard_order_item_update() returns trigger
language plpgsql as $$
begin
  if (new.order_id, new.restaurant_id, new.item_name, new.station, new.unit_price, new.quantity)
     is distinct from (old.order_id, old.restaurant_id, old.item_name, old.station, old.unit_price, old.quantity) then
    raise exception 'Order lines cannot be edited after the order is placed';
  end if;
  return new;
end $$;
create trigger guard_update before update on public.order_items
  for each row execute function private.guard_order_item_update();

create function private.protect_last_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.is_active)
     and not exists (select 1 from public.staff s
                     where s.restaurant_id = old.restaurant_id and s.id <> old.id and s.role = 'admin' and s.is_active) then
    raise exception 'A restaurant must keep at least one active admin';
  end if;
  return coalesce(new, old);
end $$;
create trigger protect_last_admin before update or delete on public.staff
  for each row execute function private.protect_last_admin();

-- ───────────── privileges (least privilege; RLS narrows further) ─────────────
revoke all on all tables in schema public from anon, authenticated;
grant select on public.menu_categories, public.menu_items to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
-- Staff never write these directly: customers go through RPCs, billing goes through the backend.
revoke insert, delete on public.orders, public.order_items, public.waiter_requests from authenticated;
revoke insert, update, delete on public.bills, public.payments from authenticated;
revoke insert, delete on public.profiles, public.restaurants from authenticated;
revoke execute on all functions in schema public from public;

-- ───────────── row level security ─────────────
alter table public.restaurants       enable row level security;
alter table public.profiles          enable row level security;
alter table public.staff             enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.menu_categories   enable row level security;
alter table public.menu_items        enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;
alter table public.waiter_requests   enable row level security;
alter table public.bills             enable row level security;
alter table public.payments          enable row level security;

-- restaurants
create policy restaurants_select on public.restaurants for select to authenticated using (private.is_member(id));
create policy restaurants_update on public.restaurants for update to authenticated
  using (private.has_role(id, array['admin']::public.app_role[]))
  with check (private.has_role(id, array['admin']::public.app_role[]));

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_restaurant(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- staff: everyone reads their own row (to learn their role); members read colleagues; admins manage
create policy staff_select on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or private.is_member(restaurant_id));
create policy staff_insert on public.staff for insert to authenticated
  with check (private.has_role(restaurant_id, array['admin']::public.app_role[]));
create policy staff_update on public.staff for update to authenticated
  using (private.has_role(restaurant_id, array['admin']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin']::public.app_role[]));
create policy staff_delete on public.staff for delete to authenticated
  using (private.has_role(restaurant_id, array['admin']::public.app_role[]));

-- tables
-- Kitchen staff have no use for the floor plan (and its QR tokens): floor staff only.
create policy tables_select on public.restaurant_tables for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy tables_insert on public.restaurant_tables for insert to authenticated
  with check (private.has_role(restaurant_id, array['admin','manager']::public.app_role[]));
create policy tables_update on public.restaurant_tables for update to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy tables_delete on public.restaurant_tables for delete to authenticated
  using (private.has_role(restaurant_id, array['admin','manager']::public.app_role[]));

-- menu: public to read (guests browse without an account), staff manage
create policy categories_select on public.menu_categories for select to anon, authenticated using (true);
create policy items_select      on public.menu_items       for select to anon, authenticated using (true);
create policy categories_write on public.menu_categories for all to authenticated
  using (private.has_role(restaurant_id, array['admin','manager']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager']::public.app_role[]));
create policy items_write on public.menu_items for all to authenticated
  using (private.has_role(restaurant_id, array['admin','manager']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager']::public.app_role[]));

-- order_items: floor staff see all lines; kitchen sees lines for their station
create policy order_items_select on public.order_items for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[])
         or private.kitchen_sees(restaurant_id, station));
create policy order_items_update on public.order_items for update to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[])
         or private.kitchen_sees(restaurant_id, station))
  with check (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[])
         or private.kitchen_sees(restaurant_id, station));

-- orders: floor staff see all; kitchen sees orders that contain at least one line they can see
create policy orders_select on public.orders for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[])
         or exists (select 1 from public.order_items oi where oi.order_id = orders.id));
create policy orders_update on public.orders for update to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));

-- waiter requests, bills, payments: floor staff only
create policy requests_select on public.waiter_requests for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy requests_update on public.waiter_requests for update to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy bills_select on public.bills for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy payments_select on public.payments for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));

-- ===== 003_customer_rpc.sql =====
-- Guests have no account. Their only way in is these functions, which take the QR token,
-- re-check everything on the server and never trust prices or totals sent by the browser.

create function public.get_table_session(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('id', r.id, 'name', r.name, 'city', r.city,
                                     'cgst_rate', r.cgst_rate, 'sgst_rate', r.sgst_rate),
    'table',      jsonb_build_object('id', t.id, 'number', t.number, 'status', t.status))
  from public.restaurant_tables t
  join public.restaurants r on r.id = t.restaurant_id
  where t.qr_token = p_token and r.is_active;
$$;

-- p_items: [{"menu_item_id": "<uuid>", "quantity": 2}, ...]
create function public.place_order(p_token text, p_items jsonb, p_notes text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_table    public.restaurant_tables;
  v_rest     public.restaurants;
  v_order    public.orders;
  v_subtotal numeric(10,2);
  v_cgst     numeric(10,2);
  v_sgst     numeric(10,2);
  v_missing  int;
  v_unavail  int;
  v_badqty   int;
begin
  select * into v_table from public.restaurant_tables where qr_token = p_token for update;
  if not found then raise exception 'This table code is not valid'; end if;
  select * into v_rest from public.restaurants where id = v_table.restaurant_id and is_active;
  if not found then raise exception 'This restaurant is not taking orders'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50
     or exists (select 1 from jsonb_array_elements(p_items) e
                where jsonb_typeof(e) <> 'object' or not (e ? 'menu_item_id' and e ? 'quantity')) then
    raise exception 'Your cart is empty or invalid';
  end if;
  if length(coalesce(p_notes, '')) > 500 then raise exception 'Notes are too long'; end if;

  if (select count(*) from public.orders where table_id = v_table.id and status = 'pending') >= 5 then
    raise exception 'Too many orders are waiting for this table. Please ask a waiter.';
  end if;

  select count(*) filter (where m.id is null),
         count(*) filter (where m.id is not null and not m.is_available),
         count(*) filter (where r.qty not between 1 and 20),
         coalesce(sum(m.price * r.qty), 0)
    into v_missing, v_unavail, v_badqty, v_subtotal
  from (select (e ->> 'menu_item_id')::uuid as menu_item_id, sum((e ->> 'quantity')::int) as qty
          from jsonb_array_elements(p_items) e group by 1) r
  left join public.menu_items m on m.id = r.menu_item_id and m.restaurant_id = v_table.restaurant_id;

  if v_missing > 0 then raise exception 'Some dishes are no longer on the menu'; end if;
  if v_unavail > 0 then raise exception 'Some dishes are unavailable right now'; end if;
  if v_badqty  > 0 then raise exception 'Quantities must be between 1 and 20'; end if;

  v_cgst := round(v_subtotal * v_rest.cgst_rate, 2);
  v_sgst := round(v_subtotal * v_rest.sgst_rate, 2);

  insert into public.orders (restaurant_id, table_id, table_number, subtotal, cgst, sgst, total_amount, notes)
  values (v_table.restaurant_id, v_table.id, v_table.number, v_subtotal, v_cgst, v_sgst,
          v_subtotal + v_cgst + v_sgst, nullif(btrim(p_notes), ''))
  returning * into v_order;

  insert into public.order_items (order_id, restaurant_id, menu_item_id, item_name, station, unit_price, quantity)
  select v_order.id, v_order.restaurant_id, m.id, m.name, m.station, m.price, r.qty
  from (select (e ->> 'menu_item_id')::uuid as menu_item_id, sum((e ->> 'quantity')::int) as qty
          from jsonb_array_elements(p_items) e group by 1) r join public.menu_items m
    on m.id = r.menu_item_id and m.restaurant_id = v_table.restaurant_id;

  update public.restaurant_tables
     set status = case when status in ('available', 'cleaning', 'ordering') then 'occupied'::public.table_status else status end,
         session_started_at = case when status in ('available', 'cleaning') or session_started_at is null
                                   then now() else session_started_at end
   where id = v_table.id;

  return jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'status', v_order.status,
                            'subtotal', v_order.subtotal, 'cgst', v_order.cgst, 'sgst', v_order.sgst,
                            'total_amount', v_order.total_amount, 'created_at', v_order.created_at);
exception
  when invalid_text_representation or invalid_parameter_value then
    raise exception 'Your cart is empty or invalid';
end $$;

-- Orders placed from this table since the current guest session began.
create function public.get_session_orders(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'order_number', o.order_number, 'status', o.status,
      'subtotal', o.subtotal, 'cgst', o.cgst, 'sgst', o.sgst, 'total_amount', o.total_amount,
      'created_at', o.created_at,
      'items', (select coalesce(jsonb_agg(jsonb_build_object(
                  'name', oi.item_name, 'quantity', oi.quantity,
                  'unit_price', oi.unit_price, 'line_total', oi.line_total) order by oi.created_at), '[]'::jsonb)
                from public.order_items oi where oi.order_id = o.id)
    ) order by o.created_at desc), '[]'::jsonb)
  from public.orders o
  join public.restaurant_tables t on t.id = o.table_id
  where t.qr_token = p_token and t.session_started_at is not null and o.created_at >= t.session_started_at;
$$;

create function public.create_waiter_request(p_token text, p_type public.request_type, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_table public.restaurant_tables;
  v_req   public.waiter_requests;
begin
  select * into v_table from public.restaurant_tables where qr_token = p_token for update;
  if not found then raise exception 'This table code is not valid'; end if;
  if length(coalesce(p_note, '')) > 200 then raise exception 'Note is too long'; end if;

  select * into v_req from public.waiter_requests
   where table_id = v_table.id and type = p_type and status in ('open', 'acknowledged') limit 1;
  if found then
    return jsonb_build_object('id', v_req.id, 'type', v_req.type, 'status', v_req.status, 'already_requested', true);
  end if;

  if (select count(*) from public.waiter_requests where table_id = v_table.id and status = 'open') >= 10 then
    raise exception 'Too many open requests for this table';
  end if;

  insert into public.waiter_requests (restaurant_id, table_id, table_number, type, note)
  values (v_table.restaurant_id, v_table.id, v_table.number, p_type, nullif(btrim(p_note), ''))
  returning * into v_req;

  if p_type = 'bill' then
    update public.restaurant_tables set status = 'bill' where id = v_table.id;
  end if;

  return jsonb_build_object('id', v_req.id, 'type', v_req.type, 'status', v_req.status, 'already_requested', false);
end $$;

grant execute on function public.get_table_session(text), public.place_order(text, jsonb, text),
  public.get_session_orders(text), public.create_waiter_request(text, public.request_type, text)
  to anon, authenticated;

-- ===== 004_storage.sql =====
-- Public bucket for dish photos. Files live under "<restaurant_id>/..." so policies can check ownership.
insert into storage.buckets (id, name, public) values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

create policy "menu images are public" on storage.objects for select
  using (bucket_id = 'menu-images');

create policy "managers upload menu images" on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-images'
    and private.has_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::public.app_role[]));

create policy "managers update menu images" on storage.objects for update to authenticated
  using (bucket_id = 'menu-images'
    and private.has_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::public.app_role[]));

create policy "managers delete menu images" on storage.objects for delete to authenticated
  using (bucket_id = 'menu-images'
    and private.has_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::public.app_role[]));

-- ===== 005_staff_rpc.sql =====
-- Runs with the caller's permissions, so Row Level Security and the table guard decide who may do it
-- (admins and managers only). The new token is generated by the database, not the browser.
create function public.regenerate_table_token(p_table_id uuid) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.restaurant_tables set qr_token = v_token where id = p_table_id;
  if not found then raise exception 'Table not found or you do not have access'; end if;
  return v_token;
end $$;

revoke execute on function public.regenerate_table_token(uuid) from public;
grant execute on function public.regenerate_table_token(uuid) to authenticated;

-- ===== 006_order_status_broadcast.sql =====
-- Phase 5: live order status for guests.
--
-- Guests have no account, so Postgres Changes (which is filtered by RLS) cannot reach them.
-- Instead, database triggers push a small "something changed" message over Realtime Broadcast
-- to a per-table channel. The browser reacts by re-reading its orders through get_session_orders,
-- which re-checks the QR token. The broadcast carries no prices, items or personal data.
--
-- The channel name is derived from the QR token with SHA-256, so a guest needs the token to know
-- which channel to join, and the token itself is never placed in a channel name.

create function private.table_channel(p_token text) returns text
language sql immutable set search_path = '' as $$
  select 'table:' || encode(sha256(convert_to('zaika:' || p_token, 'utf8')), 'hex');
$$;

-- get_table_session now also returns the channel name the guest should subscribe to.
create or replace function public.get_table_session(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('id', r.id, 'name', r.name, 'city', r.city,
                                     'cgst_rate', r.cgst_rate, 'sgst_rate', r.sgst_rate),
    'table',      jsonb_build_object('id', t.id, 'number', t.number, 'status', t.status),
    'channel',    private.table_channel(t.qr_token))
  from public.restaurant_tables t
  join public.restaurants r on r.id = t.restaurant_id
  where t.qr_token = p_token and r.is_active;
$$;

create function private.broadcast_order_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
begin
  if new.table_id is null then return new; end if;
  select qr_token into v_token from public.restaurant_tables where id = new.table_id;
  if v_token is null then return new; end if;

  -- A broadcast problem must never block an order from being placed or updated.
  begin
    perform realtime.send(
      jsonb_build_object('order_id', new.id, 'order_number', new.order_number,
                         'status', new.status, 'at', now()),
      'order_changed',
      private.table_channel(v_token),
      false);                         -- public channel: guests are anonymous
  exception when others then
    raise warning 'order broadcast failed: %', sqlerrm;
  end;
  return new;
end $$;

create trigger broadcast_insert after insert on public.orders
  for each row execute function private.broadcast_order_change();
create trigger broadcast_status after update of status on public.orders
  for each row when (old.status is distinct from new.status)
  execute function private.broadcast_order_change();

revoke execute on function private.table_channel(text), private.broadcast_order_change() from public;

-- ===== 007_menu_images_limits.sql =====
-- Phase 5B: enforce image rules on the server too, not only in the browser form.
update storage.buckets
   set file_size_limit = 2097152,                                   -- 2 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'menu-images';

-- ===== 008_staff_guards.sql =====
-- Phase 6: rules for what floor staff may do to requests and cancellations.
-- auth.uid() is null for the SQL editor, the service role and the guest RPCs, so those bypass these checks.

-- Waiter requests: staff may only move a request forward (open -> acknowledged -> resolved).
-- Who resolved it and when is stamped by the database, never taken from the browser.
create function private.guard_request_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    if (new.restaurant_id, new.table_number, new.type, new.note, new.created_at)
       is distinct from (old.restaurant_id, old.table_number, old.type, old.note, old.created_at) then
      raise exception 'Requests cannot be edited';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'open'         and new.status in ('acknowledged', 'resolved')) or
         (old.status = 'acknowledged' and new.status = 'resolved')) then
      raise exception 'Invalid request status change: % to %', old.status, new.status;
    end if;
  end if;

  if new.status is distinct from old.status and new.status = 'resolved' then
    new.resolved_at := now();
    new.resolved_by := (select auth.uid());
  else
    new.resolved_at := old.resolved_at;
    new.resolved_by := old.resolved_by;
  end if;
  return new;
end $$;
create trigger guard_update before update on public.waiter_requests
  for each row execute function private.guard_request_update();

-- Waiters can cancel an order that has not started cooking. Once it is being prepared,
-- food has been made, so only a manager or admin can cancel it.
create function private.guard_order_cancel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status = 'preparing'
     and (select auth.uid()) is not null
     and not private.has_role(old.restaurant_id, array['admin', 'manager']::public.app_role[]) then
    raise exception 'Only a manager or admin can cancel an order that is already being prepared';
  end if;
  return new;
end $$;
create trigger guard_cancel before update of status on public.orders
  for each row execute function private.guard_order_cancel();

revoke execute on function private.guard_request_update(), private.guard_order_cancel() from public;

-- ===== 009_kitchen.sql =====
-- Phase 7: Kitchen Display System rules, order-status rollup, and guest request updates.
-- auth.uid() is null for the SQL editor, the service role and the guest RPCs, so those bypass user checks.
-- pg_trigger_depth() > 1 means the change was made by another trigger (the rollups below), not by a person.

alter table public.order_items
  add column started_at timestamptz,      -- when the station began cooking this line
  add column ready_at   timestamptz;      -- when the station finished it

-- ───────────── item status: forward only, stamped by the database ─────────────
create function private.guard_item_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.order_status;
begin
  new.started_at := old.started_at;           -- timestamps are never taken from the browser
  new.ready_at   := old.ready_at;

  if new.kitchen_status is distinct from old.kitchen_status then
    if pg_trigger_depth() = 1 and (select auth.uid()) is not null then
      select status into v_order from public.orders where id = new.order_id;
      if v_order not in ('pending', 'accepted', 'preparing') then
        raise exception 'This order is no longer in the kitchen';
      end if;
      if not ((old.kitchen_status = 'pending'   and new.kitchen_status = 'preparing') or
              (old.kitchen_status = 'preparing' and new.kitchen_status = 'ready')) then
        raise exception 'Invalid kitchen status change: % to %', old.kitchen_status, new.kitchen_status;
      end if;
    end if;
    if new.kitchen_status in ('preparing', 'ready') then new.started_at := coalesce(old.started_at, now()); end if;
    if new.kitchen_status = 'ready' then new.ready_at := now(); end if;
  end if;
  return new;
end $$;
create trigger guard_status before update of kitchen_status, started_at, ready_at on public.order_items
  for each row execute function private.guard_item_status();

-- ───────────── lines -> order ─────────────
-- Cooking has begun as soon as any station starts a line, so the guest sees "Being prepared" then.
-- When every line is ready, the order is ready. Runs as the owner because kitchen staff may not update orders.
create function private.rollup_order_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_status  public.order_status;
  v_total   int;
  v_ready   int;
  v_started int;
begin
  select status into v_status from public.orders where id = new.order_id;
  if v_status is null or v_status not in ('pending', 'accepted', 'preparing') then return new; end if;

  select count(*), count(*) filter (where kitchen_status = 'ready'),
         count(*) filter (where kitchen_status in ('preparing', 'ready'))
    into v_total, v_ready, v_started
    from public.order_items where order_id = new.order_id;

  if v_started > 0 and v_status in ('pending', 'accepted') then
    update public.orders set status = 'preparing' where id = new.order_id;
    v_status := 'preparing';
  end if;
  if v_total > 0 and v_ready = v_total and v_status = 'preparing' then
    update public.orders set status = 'ready' where id = new.order_id;
  end if;
  return new;
end $$;
create trigger rollup_status after update of kitchen_status on public.order_items
  for each row execute function private.rollup_order_status();

-- ───────────── order -> lines ─────────────
-- If front-of-house moves an order to ready/served/completed, the kitchen screen must clear too.
create function private.sync_items_to_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.order_items set kitchen_status = 'ready' where order_id = new.id and kitchen_status <> 'ready';
  return new;
end $$;
create trigger sync_items after update of status on public.orders
  for each row when (new.status in ('ready', 'served', 'completed') and old.status is distinct from new.status)
  execute function private.sync_items_to_order();

-- ───────────── guest requests: live buttons ─────────────
create function private.broadcast_request_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
begin
  if new.table_id is null then return new; end if;
  select qr_token into v_token from public.restaurant_tables where id = new.table_id;
  if v_token is null then return new; end if;
  begin
    perform realtime.send(jsonb_build_object('type', new.type, 'status', new.status, 'at', now()),
                          'request_changed', private.table_channel(v_token), false);
  exception when others then
    raise warning 'request broadcast failed: %', sqlerrm;
  end;
  return new;
end $$;
create trigger broadcast_insert after insert on public.waiter_requests
  for each row execute function private.broadcast_request_change();
create trigger broadcast_status after update of status on public.waiter_requests
  for each row when (old.status is distinct from new.status)
  execute function private.broadcast_request_change();

-- What the guest's help buttons should show as "already requested".
create function public.get_open_requests(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', r.type, 'status', r.status) order by r.created_at), '[]'::jsonb)
  from public.waiter_requests r
  join public.restaurant_tables t on t.id = r.table_id
  where t.qr_token = p_token and r.status in ('open', 'acknowledged');
$$;
grant execute on function public.get_open_requests(text) to anon, authenticated;

revoke execute on function private.guard_item_status(), private.rollup_order_status(),
  private.sync_items_to_order(), private.broadcast_request_change() from public;

-- ===== 010_billing.sql =====
-- Phase 8: billing and payments.
-- Bills and payments have no INSERT/UPDATE rights for browsers (002). Everything below is a database function that
-- checks the caller's role itself. Online (card/UPI) payments can only be completed by the backend, which holds the
-- service-role key, after it has verified the payment with the gateway.

-- A bill can only ever be paid once.
create unique index payments_one_success_per_bill on public.payments (bill_id) where status = 'succeeded';

-- Closed bills and payment amounts never change.
create function private.guard_bill_closed() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status in ('paid', 'void')
     and (new.status, new.subtotal, new.cgst, new.sgst, new.discount, new.total_amount, new.paid_at)
         is distinct from (old.status, old.subtotal, old.cgst, old.sgst, old.discount, old.total_amount, old.paid_at) then
    raise exception 'A closed bill cannot be changed';
  end if;
  return new;
end $$;
create trigger guard_closed before update on public.bills for each row execute function private.guard_bill_closed();

create function private.guard_payment_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.bill_id, new.amount, new.method) is distinct from (old.bill_id, old.amount, old.method) and old.status = 'succeeded' then
    raise exception 'A completed payment cannot be changed';
  end if;
  if old.status = 'succeeded' and new.status <> 'succeeded' and new.status <> 'refunded' then
    raise exception 'A completed payment cannot be reversed here';
  end if;
  return new;
end $$;
create trigger guard_update before update on public.payments for each row execute function private.guard_payment_update();

-- A card/UPI attempt that has been "pending" this long is treated as abandoned.
create function private.payment_is_fresh(p_created timestamptz) returns boolean
language sql stable set search_path = '' as $$ select p_created > now() - interval '15 minutes' $$;

create function private.bill_amounts(p_restaurant uuid, p_subtotal numeric, p_discount numeric)
returns table (cgst numeric, sgst numeric, total numeric)
language sql stable set search_path = '' as $$
  select round((p_subtotal - p_discount) * r.cgst_rate, 2), round((p_subtotal - p_discount) * r.sgst_rate, 2),
         (p_subtotal - p_discount) + round((p_subtotal - p_discount) * r.cgst_rate, 2) + round((p_subtotal - p_discount) * r.sgst_rate, 2)
  from public.restaurants r where r.id = p_restaurant;
$$;

-- ───────────── staff: generate / refresh / void ─────────────
-- Bills the table's current session: every non-cancelled order not yet on a bill. Calling it again refreshes
-- the open bill with orders placed since. p_discount null keeps the current discount; a discount needs manager/admin.
create function public.generate_bill(p_table_id uuid, p_discount numeric default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_table    public.restaurant_tables;
  v_bill     public.bills;
  v_subtotal numeric;
  v_orders   int;
  v_discount numeric;
  v_amounts  record;
begin
  select * into v_table from public.restaurant_tables where id = p_table_id for update;
  if not found or not private.has_role(v_table.restaurant_id, array['admin','manager','waiter']::public.app_role[]) then
    raise exception 'Table not found or you do not have access';
  end if;
  if v_table.session_started_at is null then raise exception 'This table has no active guest session'; end if;

  select * into v_bill from public.bills where table_id = p_table_id and status = 'open' for update;
  if found and exists (select 1 from public.payments where bill_id = v_bill.id
                         and (status = 'succeeded' or (status = 'pending' and private.payment_is_fresh(created_at)))) then
    raise exception 'A payment is in progress for this bill. Wait for it to finish or let it expire.';
  end if;

  v_discount := coalesce(p_discount, v_bill.discount, 0);
  if p_discount is not null and p_discount <> coalesce(v_bill.discount, 0) then
    if p_discount < 0 then raise exception 'Discount cannot be negative'; end if;
    if not private.has_role(v_table.restaurant_id, array['admin','manager']::public.app_role[]) then
      raise exception 'Only a manager or admin can apply a discount';
    end if;
  end if;

  select coalesce(sum(subtotal), 0), count(*) into v_subtotal, v_orders from public.orders
   where table_id = p_table_id and status <> 'cancelled'
     and ((bill_id is null and created_at >= v_table.session_started_at) or bill_id = v_bill.id);
  if v_orders = 0 then raise exception 'There are no orders to bill for this table'; end if;
  if v_discount > v_subtotal then raise exception 'Discount cannot be more than the bill subtotal'; end if;

  select * into v_amounts from private.bill_amounts(v_table.restaurant_id, v_subtotal, v_discount);
  if v_bill.id is null then
    insert into public.bills (restaurant_id, table_id, table_number, subtotal, cgst, sgst, discount, total_amount)
    values (v_table.restaurant_id, p_table_id, v_table.number, v_subtotal, v_amounts.cgst, v_amounts.sgst, v_discount, v_amounts.total)
    returning * into v_bill;
  else
    update public.bills set subtotal = v_subtotal, cgst = v_amounts.cgst, sgst = v_amounts.sgst, discount = v_discount,
           total_amount = v_amounts.total, updated_at = now() where id = v_bill.id returning * into v_bill;
    update public.payments set status = 'failed', updated_at = now() where bill_id = v_bill.id and status = 'pending';
  end if;

  update public.orders set bill_id = v_bill.id
   where table_id = p_table_id and status <> 'cancelled' and bill_id is null and created_at >= v_table.session_started_at;
  return v_bill.id;
end $$;

create function public.void_bill(p_bill_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
begin
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found or not private.has_role(v_bill.restaurant_id, array['admin','manager']::public.app_role[]) then
    raise exception 'Bill not found or you do not have access';
  end if;
  if v_bill.status <> 'open' then raise exception 'Only an open bill can be voided'; end if;
  if exists (select 1 from public.payments where bill_id = p_bill_id
               and (status = 'succeeded' or (status = 'pending' and private.payment_is_fresh(created_at)))) then
    raise exception 'A payment is in progress for this bill';
  end if;
  update public.payments set status = 'failed', updated_at = now() where bill_id = p_bill_id and status = 'pending';
  update public.orders set bill_id = null where bill_id = p_bill_id;
  update public.bills set status = 'void', updated_at = now() where id = p_bill_id;
end $$;

-- ───────────── settling (internal) ─────────────
create function private.settle_bill(p_bill_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
begin
  update public.bills set status = 'paid', paid_at = now(), updated_at = now()
   where id = p_bill_id and status = 'open' returning * into v_bill;
  if not found then raise exception 'This bill is not open'; end if;

  update public.orders set status = 'completed' where bill_id = p_bill_id and status = 'served';
  update public.waiter_requests set status = 'resolved'
   where table_id = v_bill.table_id and type = 'bill' and status in ('open', 'acknowledged');
  update public.restaurant_tables set status = 'cleaning', session_started_at = null where id = v_bill.table_id;
end $$;

-- ───────────── cash (staff) ─────────────
create function public.record_cash_payment(p_bill_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_pay  uuid;
begin
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found or not private.has_role(v_bill.restaurant_id, array['admin','manager','waiter']::public.app_role[]) then
    raise exception 'Bill not found or you do not have access';
  end if;
  if v_bill.status <> 'open' then raise exception 'This bill is not open'; end if;
  if exists (select 1 from public.payments where bill_id = p_bill_id and status = 'pending' and private.payment_is_fresh(created_at)) then
    raise exception 'An online payment is in progress for this bill';
  end if;
  update public.payments set status = 'failed', updated_at = now() where bill_id = p_bill_id and status = 'pending';

  insert into public.payments (restaurant_id, bill_id, method, amount, status, provider, verified_at, recorded_by)
  values (v_bill.restaurant_id, p_bill_id, 'cash', v_bill.total_amount, 'succeeded', 'cash', now(), (select auth.uid()))
  returning id into v_pay;
  perform private.settle_bill(p_bill_id);
  return v_pay;
end $$;

-- ───────────── online payments (backend only) ─────────────
create function public.get_payable_bill(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('bill_id', b.id, 'bill_number', b.bill_number, 'restaurant_id', b.restaurant_id,
           'total_amount', b.total_amount,
           'pending_provider_order_id', (select p.provider_order_id from public.payments p
              where p.bill_id = b.id and p.status = 'pending' and p.amount = b.total_amount and private.payment_is_fresh(p.created_at)
              order by p.created_at desc limit 1))
  from public.bills b join public.restaurant_tables t on t.id = b.table_id
  where t.qr_token = p_token and b.status = 'open';
$$;

create function public.record_pending_payment(p_bill_id uuid, p_method public.payment_method, p_provider text, p_provider_order_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_pay  uuid;
begin
  if p_method = 'cash' then raise exception 'Cash is recorded by staff'; end if;
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found or v_bill.status <> 'open' then raise exception 'This bill is not open'; end if;
  insert into public.payments (restaurant_id, bill_id, method, amount, status, provider, provider_order_id)
  values (v_bill.restaurant_id, p_bill_id, p_method, v_bill.total_amount, 'pending', p_provider, p_provider_order_id)
  returning id into v_pay;
  return v_pay;
end $$;

-- Called only after the backend has verified the signature AND fetched the payment from the gateway.
-- Idempotent: the same payment confirmed twice (checkout return + webhook) is accepted once.
create function public.finalize_online_payment(p_provider_order_id text, p_provider_payment_id text, p_amount numeric, p_method public.payment_method)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_pay  public.payments;
  v_bill public.bills;
begin
  if p_method = 'cash' then raise exception 'Invalid payment method'; end if;
  select * into v_pay from public.payments where provider_order_id = p_provider_order_id for update;
  if not found then raise exception 'Unknown payment'; end if;

  if v_pay.status = 'succeeded' then
    if v_pay.provider_payment_id = p_provider_payment_id then
      return jsonb_build_object('bill_id', v_pay.bill_id, 'status', 'paid', 'already', true);
    end if;
    raise exception 'This payment was already completed with a different transaction';
  end if;
  if v_pay.status not in ('pending', 'failed') then raise exception 'This payment can no longer be completed'; end if;
  if p_amount <> v_pay.amount then raise exception 'Paid amount does not match the bill'; end if;

  select * into v_bill from public.bills where id = v_pay.bill_id for update;
  if v_bill.status <> 'open' then raise exception 'The bill is no longer open (refund may be needed)'; end if;
  if v_bill.total_amount <> v_pay.amount then raise exception 'The bill changed after this payment started (refund may be needed)'; end if;

  update public.payments set status = 'succeeded', method = p_method, provider_payment_id = p_provider_payment_id,
         verified_at = now(), updated_at = now() where id = v_pay.id;
  perform private.settle_bill(v_bill.id);
  return jsonb_build_object('bill_id', v_bill.id, 'status', 'paid');
end $$;

create function public.mark_payment_failed(p_provider_order_id text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set status = 'failed', updated_at = now() where provider_order_id = p_provider_order_id and status = 'pending';
$$;

-- ───────────── guest view of the bill ─────────────
create function public.get_session_bill(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_table public.restaurant_tables;
  v_rest  public.restaurants;
  v_bill  public.bills;
  v_state text;
  v_lines jsonb;
  v_preview jsonb;
  v_sub   numeric;
  v_amounts record;
begin
  select * into v_table from public.restaurant_tables where qr_token = p_token;
  if not found then return null; end if;
  select * into v_rest from public.restaurants where id = v_table.restaurant_id;

  select * into v_bill from public.bills where table_id = v_table.id and status = 'open';
  if found then v_state := 'open';
  else
    select * into v_bill from public.bills where table_id = v_table.id and status = 'paid' and paid_at > now() - interval '15 minutes'
     order by paid_at desc limit 1;
    v_state := case when found then 'paid' else 'none' end;
  end if;

  if v_state <> 'none' then
    select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) into v_lines from (
      select jsonb_build_object('name', oi.item_name, 'quantity', sum(oi.quantity), 'unit_price', oi.unit_price, 'line_total', sum(oi.line_total)) x
      from public.orders o join public.order_items oi on oi.order_id = o.id
      where o.bill_id = v_bill.id group by oi.item_name, oi.unit_price) s;
    return jsonb_build_object('state', v_state, 'lines', v_lines,
      'bill', jsonb_build_object('id', v_bill.id, 'bill_number', v_bill.bill_number, 'subtotal', v_bill.subtotal, 'cgst', v_bill.cgst,
         'sgst', v_bill.sgst, 'discount', v_bill.discount, 'total_amount', v_bill.total_amount, 'paid_at', v_bill.paid_at, 'created_at', v_bill.created_at,
         'method', (select p.method from public.payments p where p.bill_id = v_bill.id and p.status = 'succeeded' limit 1)),
      'payment_pending', exists (select 1 from public.payments p where p.bill_id = v_bill.id and p.status = 'pending' and private.payment_is_fresh(p.created_at)),
      'restaurant', jsonb_build_object('name', v_rest.name, 'city', v_rest.city),
      'table_number', v_table.number);
  end if;

  -- No bill yet: show the running tab so the guest knows what to expect.
  select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) into v_lines from (
    select jsonb_build_object('name', oi.item_name, 'quantity', sum(oi.quantity), 'unit_price', oi.unit_price, 'line_total', sum(oi.line_total)) x
    from public.orders o join public.order_items oi on oi.order_id = o.id
    where o.table_id = v_table.id and o.bill_id is null and o.status <> 'cancelled'
      and v_table.session_started_at is not null and o.created_at >= v_table.session_started_at
    group by oi.item_name, oi.unit_price) s;
  select coalesce(sum((e->>'line_total')::numeric), 0) into v_sub from jsonb_array_elements(v_lines) e;
  select * into v_amounts from private.bill_amounts(v_table.restaurant_id, v_sub, 0);
  return jsonb_build_object('state', 'none', 'lines', v_lines,
    'preview', jsonb_build_object('subtotal', v_sub, 'cgst', v_amounts.cgst, 'sgst', v_amounts.sgst, 'total_amount', v_amounts.total),
    'restaurant', jsonb_build_object('name', v_rest.name, 'city', v_rest.city), 'table_number', v_table.number);
end $$;

-- ───────────── tell the guest's screen when the bill changes ─────────────
create function private.broadcast_bill_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_table uuid;
begin
  -- Separate statements on purpose: PL/pgSQL rejects a reference to a column the firing table doesn't have.
  if tg_table_name = 'bills' then
    v_table := new.table_id;
  else
    select b.table_id into v_table from public.bills b where b.id = new.bill_id;
  end if;
  if v_table is null then return new; end if;
  select qr_token into v_token from public.restaurant_tables where id = v_table;
  if v_token is null then return new; end if;
  begin
    perform realtime.send(jsonb_build_object('status', new.status, 'at', now()), 'bill_changed', private.table_channel(v_token), false);
  exception when others then
    raise warning 'bill broadcast failed: %', sqlerrm;
  end;
  return new;
end $$;
create trigger broadcast_insert after insert on public.bills for each row execute function private.broadcast_bill_change();
create trigger broadcast_status after update of status, total_amount on public.bills
  for each row when (old.status is distinct from new.status or old.total_amount is distinct from new.total_amount)
  execute function private.broadcast_bill_change();
create trigger broadcast_status after insert or update of status on public.payments
  for each row execute function private.broadcast_bill_change();

-- ───────────── who may call what ─────────────
revoke execute on function public.generate_bill(uuid, numeric), public.void_bill(uuid), public.record_cash_payment(uuid),
  public.get_payable_bill(text), public.record_pending_payment(uuid, public.payment_method, text, text),
  public.finalize_online_payment(text, text, numeric, public.payment_method), public.mark_payment_failed(text),
  public.get_session_bill(text) from public;
revoke execute on function private.guard_bill_closed(), private.guard_payment_update(), private.payment_is_fresh(timestamptz),
  private.bill_amounts(uuid, numeric, numeric), private.settle_bill(uuid), private.broadcast_bill_change() from public;
grant execute on function public.generate_bill(uuid, numeric), public.void_bill(uuid), public.record_cash_payment(uuid) to authenticated;
grant execute on function public.get_session_bill(text) to anon, authenticated;
grant execute on function public.get_payable_bill(text), public.record_pending_payment(uuid, public.payment_method, text, text),
  public.finalize_online_payment(text, text, numeric, public.payment_method), public.mark_payment_failed(text) to service_role;

-- ===== 011_analytics.sql =====
-- Phase 9: analytics. One function does all the aggregation in SQL, in the restaurant's own timezone.
-- Only admins and managers of that restaurant may call it.
--
-- Definitions (also shown in the UI):
--   Revenue            = total of PAID bills (after discount, including tax), by the day they were paid. Void bills and unpaid bills are excluded.
--   Orders             = orders placed in the range that were not cancelled. Avg order value = their average total (before any bill discount).
--   Popular dishes     = quantity ordered in the range, excluding cancelled orders.
--   Category sales     = ordered value before tax in the range, excluding cancelled orders. It will not match revenue exactly (tax, discounts, unpaid tabs).
--   Pending / occupancy = live right now, not tied to the range.

alter table public.restaurants add column timezone text not null default 'Asia/Kolkata';

create function public.get_analytics(p_restaurant uuid, p_range text default '7d') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz         text;
  v_days       int;
  v_today      timestamptz;
  v_start      timestamptz;
  v_local_day  date;
  v_rev        numeric; v_bills int; v_all numeric; v_sales_today numeric;
  v_orders     int; v_cancelled int; v_completed int; v_avg numeric;
  v_pending    int; v_tables int; v_busy int;
  v_trend      jsonb; v_dishes jsonb; v_categories jsonb; v_methods jsonb;
begin
  if not private.has_role(p_restaurant, array['admin', 'manager']::public.app_role[]) then
    raise exception 'You do not have access to analytics for this restaurant';
  end if;
  v_days := case p_range when 'today' then 1 when '7d' then 7 when '30d' then 30 end;
  if v_days is null then raise exception 'Unknown range'; end if;

  select timezone into v_tz from public.restaurants where id = p_restaurant;
  v_local_day := (now() at time zone v_tz)::date;
  v_today := v_local_day::timestamp at time zone v_tz;                         -- local midnight today
  v_start := (v_local_day - (v_days - 1))::timestamp at time zone v_tz;        -- local midnight, first day of the range

  select coalesce(sum(total_amount), 0), count(*) into v_rev, v_bills
    from public.bills where restaurant_id = p_restaurant and status = 'paid' and paid_at >= v_start;
  select coalesce(sum(total_amount), 0) into v_all
    from public.bills where restaurant_id = p_restaurant and status = 'paid';
  select coalesce(sum(total_amount), 0) into v_sales_today
    from public.bills where restaurant_id = p_restaurant and status = 'paid' and paid_at >= v_today;

  select count(*) filter (where status <> 'cancelled'), count(*) filter (where status = 'cancelled'),
         count(*) filter (where status = 'completed'),
         coalesce(round(avg(total_amount) filter (where status <> 'cancelled'), 2), 0)
    into v_orders, v_cancelled, v_completed, v_avg
    from public.orders where restaurant_id = p_restaurant and created_at >= v_start;
  select count(*) into v_pending from public.orders where restaurant_id = p_restaurant and status = 'pending';
  select count(*), count(*) filter (where status in ('occupied', 'ordering', 'bill')) into v_tables, v_busy
    from public.restaurant_tables where restaurant_id = p_restaurant;

  -- Trend: hourly for today, daily otherwise. Empty buckets are filled with zeros so the chart has no gaps.
  if p_range = 'today' then
    select jsonb_agg(jsonb_build_object('label', lpad(h::text, 2, '0') || ':00', 'revenue', coalesce(r.rev, 0), 'orders', coalesce(o.n, 0)) order by h)
      into v_trend
      from generate_series(0, 23) h
      left join (select extract(hour from paid_at at time zone v_tz)::int hr, sum(total_amount) rev
                   from public.bills where restaurant_id = p_restaurant and status = 'paid' and paid_at >= v_start group by 1) r on r.hr = h
      left join (select extract(hour from created_at at time zone v_tz)::int hr, count(*) n
                   from public.orders where restaurant_id = p_restaurant and status <> 'cancelled' and created_at >= v_start group by 1) o on o.hr = h;
  else
    select jsonb_agg(jsonb_build_object('label', to_char(d, 'DD Mon'), 'date', d, 'revenue', coalesce(r.rev, 0), 'orders', coalesce(o.n, 0)) order by d)
      into v_trend
      from (select (v_local_day - g)::date d from generate_series(0, v_days - 1) g) days
      left join (select (paid_at at time zone v_tz)::date dd, sum(total_amount) rev
                   from public.bills where restaurant_id = p_restaurant and status = 'paid' and paid_at >= v_start group by 1) r on r.dd = days.d
      left join (select (created_at at time zone v_tz)::date dd, count(*) n
                   from public.orders where restaurant_id = p_restaurant and status <> 'cancelled' and created_at >= v_start group by 1) o on o.dd = days.d;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('name', n, 'quantity', q, 'sales', s) order by q desc, n), '[]'::jsonb) into v_dishes
    from (select oi.item_name n, sum(oi.quantity)::int q, sum(oi.line_total) s
            from public.order_items oi join public.orders o on o.id = oi.order_id
           where o.restaurant_id = p_restaurant and o.status <> 'cancelled' and o.created_at >= v_start
           group by oi.item_name order by sum(oi.quantity) desc, oi.item_name limit 8) t;

  select coalesce(jsonb_agg(jsonb_build_object('name', cat, 'sales', s, 'quantity', q) order by s desc, cat), '[]'::jsonb) into v_categories
    from (select coalesce(c.name, 'Removed items') cat, sum(oi.line_total) s, sum(oi.quantity)::int q
            from public.order_items oi
            join public.orders o on o.id = oi.order_id
            left join public.menu_items mi on mi.id = oi.menu_item_id
            left join public.menu_categories c on c.id = mi.category_id
           where o.restaurant_id = p_restaurant and o.status <> 'cancelled' and o.created_at >= v_start
           group by 1) t;

  select coalesce(jsonb_agg(jsonb_build_object('method', m, 'amount', a, 'count', n) order by a desc), '[]'::jsonb) into v_methods
    from (select p.method m, sum(p.amount) a, count(*)::int n
            from public.payments p join public.bills b on b.id = p.bill_id
           where p.restaurant_id = p_restaurant and p.status = 'succeeded' and b.status = 'paid' and b.paid_at >= v_start
           group by p.method) t;

  return jsonb_build_object(
    'range', p_range, 'timezone', v_tz, 'since', v_start, 'generated_at', now(),
    'revenue', v_rev, 'paid_bills', v_bills, 'revenue_all_time', v_all, 'sales_today', v_sales_today,
    'orders', v_orders, 'cancelled_orders', v_cancelled, 'completed_orders', v_completed, 'avg_order_value', v_avg,
    'pending_orders', v_pending,
    'tables_total', v_tables, 'tables_busy', v_busy,
    'trend', coalesce(v_trend, '[]'::jsonb), 'popular_dishes', v_dishes, 'categories', v_categories, 'payment_methods', v_methods);
end $$;

revoke execute on function public.get_analytics(uuid, text) from public;
grant execute on function public.get_analytics(uuid, text) to authenticated;

-- ===== 012_indexes.sql =====
-- Phase 10: indexes for analytics and history queries (get_analytics filters by restaurant + time).
create index if not exists orders_restaurant_created_idx on public.orders (restaurant_id, created_at desc);
create index if not exists bills_paid_idx on public.bills (restaurant_id, paid_at desc) where status = 'paid';


-- ===== 013_server_grants_and_upi.sql =====
-- The API server reads and adds staff; newer Supabase projects do not grant this automatically.
grant select, insert on public.staff to service_role;

-- Staff confirm a UPI payment made to the restaurant's own QR scanner.
create function public.record_upi_payment(p_bill_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_pay  uuid;
begin
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found or not private.has_role(v_bill.restaurant_id, array['admin','manager','waiter']::public.app_role[]) then
    raise exception 'Bill not found or you do not have access';
  end if;
  if v_bill.status <> 'open' then raise exception 'This bill is not open'; end if;
  if exists (select 1 from public.payments where bill_id = p_bill_id and status = 'pending' and private.payment_is_fresh(created_at)) then
    raise exception 'An online payment is in progress for this bill';
  end if;
  update public.payments set status = 'failed', updated_at = now() where bill_id = p_bill_id and status = 'pending';

  insert into public.payments (restaurant_id, bill_id, method, amount, status, provider, verified_at, recorded_by)
  values (v_bill.restaurant_id, p_bill_id, 'upi', v_bill.total_amount, 'succeeded', 'manual_upi', now(), (select auth.uid()))
  returning id into v_pay;
  perform private.settle_bill(p_bill_id);
  return v_pay;
end $$;

revoke execute on function public.record_upi_payment(uuid) from public, anon;
grant execute on function public.record_upi_payment(uuid) to authenticated;

-- ===== 014_ratings_and_popular.sql =====
-- Guest ratings (one per order) and popular dishes. Guests act only through the two functions below.
create table public.order_ratings (
  order_id      uuid primary key references public.orders (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  rating        smallint not null check (rating between 1 and 5),
  created_at    timestamptz not null default now()
);
alter table public.order_ratings enable row level security;
revoke all on public.order_ratings from public, anon, authenticated;
grant select on public.order_ratings to authenticated;
create policy order_ratings_read on public.order_ratings for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager']::public.app_role[]));

create function public.rate_order(p_token text, p_order_id uuid, p_rating integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_ratings (order_id, restaurant_id, rating)
  select o.id, o.restaurant_id, p_rating
  from public.orders o join public.restaurant_tables t on t.id = o.table_id
  where o.id = p_order_id and t.qr_token = p_token and t.session_started_at is not null
    and o.created_at >= t.session_started_at and o.status in ('served', 'completed')
  on conflict (order_id) do update set rating = excluded.rating;
  if not found then raise exception 'This order cannot be rated'; end if;
end $$;

-- Up to three dishes ordered at least 3 times in the last 30 days. Returns ids only, never sales figures.
create function public.popular_dishes(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(menu_item_id order by qty desc), '[]'::jsonb) from (
    select i.menu_item_id, sum(i.quantity) as qty
    from public.restaurant_tables t
    join public.orders o on o.restaurant_id = t.restaurant_id
    join public.order_items i on i.order_id = o.id
    where t.qr_token = p_token and o.status <> 'cancelled' and o.created_at > now() - interval '30 days'
      and i.menu_item_id is not null
    group by i.menu_item_id having sum(i.quantity) >= 3
    order by qty desc limit 3
  ) top;
$$;

revoke execute on function public.rate_order(text, uuid, integer), public.popular_dishes(text) from public;
grant execute on function public.rate_order(text, uuid, integer), public.popular_dishes(text) to anon, authenticated;

-- ===== 015_rate_after_bill.sql =====
-- Payment ends the table session, so rate_order stops working. This lets the guest rate a just-paid bill.
create function public.rate_bill(p_token text, p_bill_id uuid, p_rating integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_ratings (order_id, restaurant_id, rating)
  select o.id, o.restaurant_id, p_rating
  from public.bills b
  join public.restaurant_tables t on t.id = b.table_id
  join public.orders o on o.bill_id = b.id
  where b.id = p_bill_id and t.qr_token = p_token and b.status = 'paid'
    and b.paid_at > now() - interval '1 hour' and o.status <> 'cancelled'
  on conflict (order_id) do update set rating = excluded.rating;
  if not found then raise exception 'This bill cannot be rated'; end if;
end $$;
revoke execute on function public.rate_bill(text, uuid, integer) from public;
grant execute on function public.rate_bill(text, uuid, integer) to anon, authenticated;

-- ===== 016_table_areas.sql =====
-- Floors and areas ("Ground floor", "Terrace"). Table numbers stay unique across the whole restaurant.
alter table public.restaurant_tables
  add column area text not null default 'Ground floor' check (char_length(btrim(area)) between 1 and 30);

create or replace function private.guard_table_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not private.has_role(old.restaurant_id, array['admin','manager']::public.app_role[])
     and (new.restaurant_id, new.number, new.capacity, new.area, new.pos_x, new.pos_y, new.qr_token)
         is distinct from (old.restaurant_id, old.number, old.capacity, old.area, old.pos_x, old.pos_y, old.qr_token) then
    raise exception 'Only managers and admins can edit table details';
  end if;
  return new;
end $$;

-- ===== 017_marathi_and_special.sql =====
-- Marathi dish names and a "today's special" flag.
alter table public.menu_items
  add column name_mr text check (char_length(name_mr) <= 100),
  add column is_special boolean not null default false;

-- ===== 018_single_staff_role.sql =====
-- One "Staff" role: waiter and kitchen accounts get the same access. Manager and admin are unchanged.
create or replace function private.has_role(rid uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.is_active
      and (s.role = any (roles)
        or (s.role in ('waiter', 'kitchen') and roles && array['waiter', 'kitchen']::public.app_role[])));
$$;

create or replace function private.kitchen_sees(rid uuid, item_station public.kitchen_station) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.is_active
      and s.role in ('waiter', 'kitchen') and (s.station is null or s.station = item_station));
$$;

-- ===== 019_table_waiter.sql =====
-- A table can have one assigned waiter; a waiter can have at most 5 tables.
alter table public.restaurant_tables
  add column assigned_staff_id uuid references public.staff (id) on delete set null;
create index restaurant_tables_assigned_idx on public.restaurant_tables (assigned_staff_id);

create function private.check_table_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_staff_id is null then return new; end if;
  perform 1 from public.staff s where s.id = new.assigned_staff_id and s.restaurant_id = new.restaurant_id for update;
  if not found then raise exception 'That staff member is not part of this restaurant'; end if;
  if (select count(*) from public.restaurant_tables t where t.assigned_staff_id = new.assigned_staff_id and t.id <> new.id) >= 5 then
    raise exception 'A waiter can have at most 5 tables';
  end if;
  return new;
end $$;
create trigger restaurant_tables_assignment before insert or update of assigned_staff_id on public.restaurant_tables
  for each row execute function private.check_table_assignment();

create or replace function private.guard_table_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not private.has_role(old.restaurant_id, array['admin','manager']::public.app_role[])
     and (new.restaurant_id, new.number, new.capacity, new.area, new.pos_x, new.pos_y, new.qr_token, new.assigned_staff_id)
         is distinct from (old.restaurant_id, old.number, old.capacity, old.area, old.pos_x, old.pos_y, old.qr_token, old.assigned_staff_id)
     -- removing a staff member clears their tables
     and not (new.assigned_staff_id is null and not exists (select 1 from public.staff s where s.id = old.assigned_staff_id)) then
    raise exception 'Only managers and admins can edit table details';
  end if;
  return new;
end $$;

-- ===== 020_paired_dishes.sql =====
-- Dishes often ordered with what this table has ordered (at least 2 past orders, last 90 days). Ids only.
create function public.paired_dishes(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct i.menu_item_id, t.restaurant_id
    from public.restaurant_tables t
    join public.orders o on o.table_id = t.id and o.created_at >= t.session_started_at and o.status <> 'cancelled'
    join public.order_items i on i.order_id = o.id
    where t.qr_token = p_token and i.menu_item_id is not null
  ), pairs as (
    select other.menu_item_id, count(distinct o.id) as times
    from mine
    join public.order_items i on i.menu_item_id = mine.menu_item_id
    join public.orders o on o.id = i.order_id and o.restaurant_id = mine.restaurant_id
      and o.status <> 'cancelled' and o.created_at > now() - interval '90 days'
    join public.order_items other on other.order_id = o.id
    where other.menu_item_id is not null and other.menu_item_id not in (select menu_item_id from mine)
    group by other.menu_item_id having count(distinct o.id) >= 2
    order by times desc limit 3
  )
  select coalesce(jsonb_agg(menu_item_id order by times desc), '[]'::jsonb) from pairs;
$$;
revoke execute on function public.paired_dishes(text) from public;
grant execute on function public.paired_dishes(text) to anon, authenticated;

-- ===== 021_soldout_and_bookings.sql =====
-- Any staff member can mark a dish sold out, without being able to change the rest of the menu.
create function public.set_dish_available(p_item_id uuid, p_available boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.menu_items set is_available = p_available
   where id = p_item_id and private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]);
  if not found then raise exception 'You cannot change this dish'; end if;
end $$;
revoke execute on function public.set_dish_available(uuid, boolean) from public, anon;
grant execute on function public.set_dish_available(uuid, boolean) to authenticated;

create table public.bookings (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  phone         text not null check (phone ~ '^\+?[0-9 ]{7,15}$'),
  visit_at      timestamptz not null,
  guests        smallint not null check (guests between 1 and 20),
  status        text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  created_at    timestamptz not null default now()
);
alter table public.bookings enable row level security;
revoke all on public.bookings from public, anon, authenticated;
grant select, update on public.bookings to authenticated;
create policy bookings_read on public.bookings for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy bookings_change on public.bookings for update to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));

-- Public booking request, limited to slow down spam. One restaurant per installation.
create function public.request_booking(p_name text, p_phone text, p_visit_at timestamptz, p_guests integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_rid uuid;
begin
  select id into v_rid from public.restaurants order by created_at limit 1;
  if p_visit_at < now() or p_visit_at > now() + interval '60 days' then raise exception 'Choose a time within the next 60 days'; end if;
  if (select count(*) from public.bookings where phone = btrim(p_phone) and status = 'pending') >= 3
     or (select count(*) from public.bookings where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many requests. Please call the restaurant.';
  end if;
  insert into public.bookings (restaurant_id, name, phone, visit_at, guests)
  values (v_rid, btrim(p_name), btrim(p_phone), p_visit_at, p_guests);
end $$;
revoke execute on function public.request_booking(text, text, timestamptz, integer) from public;
grant execute on function public.request_booking(text, text, timestamptz, integer) to anon, authenticated;

-- ===== 022_waiting_queue.sql =====
-- Walk-in waiting queue, at most 10 waiting groups per section. Guests act only through the functions.
create table public.queue (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  section       text not null check (section in ('Family', 'Couple', 'General')),
  number        integer not null,
  name          text not null check (char_length(name) between 1 and 60),
  guests        smallint not null check (guests between 1 and 20),
  status        text not null default 'waiting' check (status in ('waiting', 'seated', 'left')),
  created_at    timestamptz not null default now()
);
alter table public.queue enable row level security;
revoke all on public.queue from public, anon, authenticated;
grant select, update on public.queue to authenticated;
create policy queue_read on public.queue for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy queue_change on public.queue for update to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));

create function public.join_queue(p_section text, p_name text, p_guests integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_rid uuid; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('queue' || p_section));
  select id into v_rid from public.restaurants order by created_at limit 1;
  if (select count(*) from public.queue where section = p_section and status = 'waiting' and created_at > now() - interval '3 hours') >= 10 then
    raise exception 'This queue is full. Please ask at the counter.';
  end if;
  insert into public.queue (restaurant_id, section, number, name, guests)
  values (v_rid, p_section, 1 + coalesce((select max(number) from public.queue where section = p_section
            and (created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date), 0), btrim(p_name), p_guests)
  returning id into v_id;
  return v_id;
end $$;

create function public.queue_status(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('number', q.number, 'section', q.section,
    'status', case when q.status = 'waiting' and q.created_at <= now() - interval '3 hours' then 'left' else q.status end,
    'ahead', (select count(*) from public.queue a where a.section = q.section and a.status = 'waiting'
               and a.created_at < q.created_at and a.created_at > now() - interval '3 hours'))
  from public.queue q where q.id = p_id;
$$;

create function public.leave_queue(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.queue set status = 'left' where id = p_id and status = 'waiting';
$$;
revoke execute on function public.join_queue(text, text, integer), public.queue_status(uuid), public.leave_queue(uuid) from public;
grant execute on function public.join_queue(text, text, integer), public.queue_status(uuid), public.leave_queue(uuid) to anon, authenticated;
