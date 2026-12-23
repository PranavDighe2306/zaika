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
