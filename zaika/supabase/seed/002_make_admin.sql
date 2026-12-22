-- 1) Create your user first: Supabase dashboard > Authentication > Users > Add user (tick "Auto Confirm").
-- 2) Put that email below and run this once to make yourself the admin of the sample restaurant.
insert into public.staff (user_id, restaurant_id, role)
select id, '00000000-0000-0000-0000-0000000000a1', 'admin'
from auth.users where email = 'you@example.com';
