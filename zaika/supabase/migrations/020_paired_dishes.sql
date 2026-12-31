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
