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
