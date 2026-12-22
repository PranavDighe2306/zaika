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
