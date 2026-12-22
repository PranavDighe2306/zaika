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
