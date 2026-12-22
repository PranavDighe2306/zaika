# Supabase setup

1. Create a project at supabase.com.
2. SQL editor: run `all_migrations.sql` once (or the files in `migrations/` in order, 001 → 012), then `seed/001_sample_restaurant.sql`.
3. Authentication → Sign In / Providers → Email: **turn off "Allow new users to sign up"**.
   Staff accounts are created by an admin from the Team page, so nobody can self-register.
4. Authentication → Users → Add user (tick Auto Confirm). Put that email into `seed/002_make_admin.sql` and run it.
5. Project Settings → API:
   - `client/.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the anon key is public by design)
   - `server/.env`: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (secret, never in `client/`)
6. Run `client` and `server`, open `/login`.

Guests never sign in. They call `get_table_session`, `place_order`, `get_session_orders` and
`create_waiter_request` with the QR token, and the database re-checks everything.

## Phase 5: live order status (local test)

- Run `006_order_status_broadcast.sql`. It makes the database broadcast `order_changed` to a per-table
  Realtime channel whenever an order is placed or its status changes.
- Dashboard → Realtime → Settings: leave **"Allow public access"** ON. Guests are anonymous, so they
  join a *public* channel. The channel name is a SHA-256 of the QR token (unguessable without the token)
  and the message only holds order id, number and status. Prices/items are re-read through `get_session_orders`.
- No Supabase account needed to check the SQL: `cd supabase/tests && npm i @electric-sql/pglite && node phase5-order-flow.test.mjs ../..`
  (runs 001-003, 005, 006 + seed in an in-process Postgres with stubbed `auth`/`realtime`; place an order as `anon`,
  confirms anon cannot read `orders`, and that each status change produces a broadcast).
- Manual end-to-end: open `/admin/floor`, copy table 5's QR link, open it on a phone/second tab, order,
  then in the SQL editor run `update orders set status = 'preparing' where status = 'pending';`
  and watch the guest's Orders tab change without a refresh.

## Phase 5B: menu management
- Run `007_menu_images_limits.sql` (bucket limits: 2 MB, JPG/PNG/WebP, enforced by Supabase Storage, not just the form).
- Sign in as admin or manager -> `/admin/menu`. Photos are stored at `menu-images/<restaurant_id>/<random>.<ext>`;
  the storage policy only lets admins/managers of that restaurant write there.
- Tests (no Supabase account): `cd supabase/tests && npm i @electric-sql/pglite && node phase5b-menu.test.mjs ../..`

## Phase 6: staff dashboard
- Run `008_staff_guards.sql` (request status can only move forward and is stamped with who/when by the database;
  waiters can't cancel an order once it is being prepared, managers/admins can).
- Test (no Supabase account): `cd supabase/tests && npm i @electric-sql/pglite && node phase6-staff.test.mjs ../..`
- Realtime: `orders`, `order_items`, `waiter_requests`, `restaurant_tables` are already in the `supabase_realtime`
  publication (001). Staff screens use Postgres Changes, which Supabase filters through Row Level Security.
- Create a waiter: sign in as admin -> Team -> add staff with role Waiter, then sign in as them at `/login` -> `/staff`.

## Phase 7: kitchen display + guest help buttons
- Run `009_kitchen.sql`. Adds `order_items.started_at/ready_at`, forward-only line status (pending -> preparing -> ready),
  line -> order rollup, order -> line sync, a `request_changed` broadcast to the guest's table channel, and `get_open_requests(token)`.
- A station cook is a `staff` row with role `kitchen` and `station` set (Team page). `station` empty = sees every station.
  RLS (002) does the filtering, so a Tandoor cook only ever receives Tandoor lines.
- Test (no Supabase account): `cd supabase/tests && npm i @electric-sql/pglite && node phase7-kitchen.test.mjs ../..`

## Phase 8: billing and payments (test mode)
- Run `010_billing.sql`. Bills and payments stay write-protected for browsers; staff use `generate_bill`, `void_bill` and
  `record_cash_payment` (role-checked inside the database). `finalize_online_payment` and friends are callable only with the
  service-role key, i.e. only by the Express server.
- Server (`server/.env`): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (TEST keys, `rzp_test_...`), `RAZORPAY_WEBHOOK_SECRET`.
  Live keys are refused unless `ALLOW_LIVE_PAYMENTS=true`. Client (`client/.env`): `VITE_API_URL=http://localhost:4000`.
- Razorpay dashboard (Test Mode): Webhooks -> `https://<public-server-url>/api/payments/webhook`, events `payment.captured` and
  `order.paid`, same secret as `RAZORPAY_WEBHOOK_SECRET`. For local testing expose the server with a tunnel (e.g. ngrok); the checkout
  return path works without the webhook, the webhook only covers "guest closed the page right after paying".
- Test cards/UPI: use Razorpay's test credentials (e.g. UPI `success@razorpay`, test card 4111 1111 1111 1111, any future expiry, any CVV).
- Tests: `cd supabase/tests && node phase8-billing.test.mjs ../..` (47 checks) and `cd server && npm i && npm test` (16 checks).

## Phase 9: analytics
- Run `011_analytics.sql`. It adds `restaurants.timezone` (default `Asia/Kolkata`) and `get_analytics(restaurant, range)`, callable only by admin/manager of that restaurant.
