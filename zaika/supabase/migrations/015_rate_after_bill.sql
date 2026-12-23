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
