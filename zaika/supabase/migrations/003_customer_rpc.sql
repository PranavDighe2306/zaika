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
