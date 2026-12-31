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
