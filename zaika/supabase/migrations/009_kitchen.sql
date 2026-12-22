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
