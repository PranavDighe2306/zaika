-- Phase 10: indexes for analytics and history queries (get_analytics filters by restaurant + time).
create index if not exists orders_restaurant_created_idx on public.orders (restaurant_id, created_at desc);
create index if not exists bills_paid_idx on public.bills (restaurant_id, paid_at desc) where status = 'paid';
