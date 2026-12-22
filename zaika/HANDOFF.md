# Zaika handoff (end of Phase 10, code complete)

## Status
Phases 1-9 done: shell, customer UI, floor + QR, Supabase schema/auth/RLS/Team, guest ordering + live status, admin menu + photos,
staff dashboard, Kitchen Display System + guest help buttons, **billing + test-mode payments (Phase 8)**, **analytics dashboard (Phase 9)**.
**All 10 phases are built.** What remains is a manual trial on real services (see "Phase 10 progress").

## Phase 10 progress
Done:
- `supabase/migrations/012_indexes.sql` (orders by restaurant+created_at, paid bills by restaurant+paid_at). Run after 011.
- `supabase/tests/run-all.mjs` + `package.json`: `cd supabase/tests && npm i && npm test` runs every `*.test.mjs` plus server tests. Last run: all 7 groups PASS
  (phase5, 5b, 6: 25, 7: 25, 8: 47, 9: 28, server: 16).
- `DEPLOYMENT.md`: Supabase setup order, Realtime publication tables, server + client hosting, env vars, Razorpay webhook, production checklist.
- Server: `npm start` uses `--env-file-if-exists` (no crash when hosts supply env vars), `engines node >=22.9`, new `TRUST_PROXY` env so rate limits see real client IPs.
- Client: `vercel.json` and `public/_redirects` for SPA refresh on `/t/...`, `/staff`, `/admin`.
Also done (second half):
- `supabase/tests/phase10-grants.test.mjs` (23 checks): enumerates function and table privileges. anon can execute exactly the 6 guest RPCs; staff RPCs are authenticated-only;
  the 4 payment functions are service_role-only and refused at call time; no private-schema function is callable by anon; every security-definer function pins `search_path`;
  RLS is on every public table; anon cannot write anything and reads only menu/restaurant tables; anon sees 0 rows of bills/payments/orders/etc.
- `client/e2e/smoke.mjs` (9 checks, `cd client && npm i && npx playwright install chromium && npm run test:e2e`): builds the app with dummy env, serves it, mocks Supabase,
  and checks guest place_order body (ids/quantities only), staff Accept, kitchen timer + Start, admin analytics + range switch, waiter kept out of /admin.
- README rewritten (surfaces, security model, tests, layout).
Added after: `supabase/all_migrations.sql` (001-012 in one paste) and `scripts/check-live.mjs` (anon-key lockdown check against a deployed project, see DEPLOYMENT.md section 6).
Remaining (needs YOUR accounts, cannot be done in the sandbox): follow DEPLOYMENT.md on a real Supabase project; verify Realtime delivery, image upload, staff login/Team invites,
then a real Razorpay TEST payment and webhook delivery. Fix whatever differs from the mocks.

## Phase 9, what was added (analytics at /admin, admin + manager only)
- `supabase/migrations/011_analytics.sql`: adds `restaurants.timezone` (default `Asia/Kolkata`) and ONE function `public.get_analytics(p_restaurant, p_range)`
  (`today` | `7d` | `30d`), security definer, raises unless the caller is admin/manager of that restaurant, granted to `authenticated` only (not anon).
  Returns one JSON: revenue, paid bills, all-time revenue, today's sales, orders, cancelled/completed counts, avg order value, pending orders,
  tables busy/total, trend (24 hourly buckets for today, else daily buckets, gaps filled with 0), top 8 dishes, category sales, payment-method mix.
- Definitions (also printed at the bottom of the page): **revenue = PAID bills by `paid_at`** (after discount, incl. tax; void/unpaid excluded).
  Orders/avg value/dishes/categories exclude cancelled orders. Category sales are ordered value before tax, so they won't equal revenue.
  Pending orders and occupancy are live ("right now"), not range-bound. Dishes whose menu item was deleted show under "Removed items".
- Day boundaries use the restaurant timezone, computed in SQL. No UI to change the timezone yet: `update restaurants set timezone='...' where id=...`.
- Client: `hooks/useAnalytics.js` (range state, `useLiveTable` on orders/bills/restaurant_tables, so cards refresh live; stale-range responses ignored),
  `pages/admin/AnalyticsPage.jsx` (8 cards, Recharts area/bar/donut, loading skeleton, empty note, error banner with Retry). `AdminPages.jsx` stub deleted;
  `App.jsx` now imports `AnalyticsPage`.
- Run `011_analytics.sql` in Supabase after 010.

## Verified (Phase 9)
- `supabase/tests/phase9-analytics.test.mjs`: 28/28 on PGlite (seeded paid/void/old bills, cancelled orders, two restaurants: totals, ranges, local-midnight
  boundary, hourly/daily buckets, exclusions, category/dish aggregation, waiter/kitchen/other-restaurant/anon denied, bad range rejected, timezone change).
- `vite build` passes. Playwright with mocked RPC: cards, range switch calls `get_analytics` with `p_range:"today"`, charts render, error banner on a 500.
- NOT verified: real Supabase (live updates over Realtime, the RPC through PostgREST), large data volumes (no indexes added beyond existing ones; add
  `(restaurant_id, created_at)` / `(restaurant_id, paid_at)` indexes if it gets slow).
- Run: `cd supabase/tests && npm i @electric-sql/pglite && node phase9-analytics.test.mjs ../..`

## Local test checklist (Phase 9)
1. Run 011, sign in as admin/manager, open /admin: numbers match your Supabase tables (paid bills sum = Total revenue).
2. Pay a bill (cash or test UPI): Today's sales and the trend update without reload. Cancel an order: it leaves Orders/popular dishes.
3. Sign in as waiter/kitchen: /admin redirects, and calling `get_analytics` returns an error.

## Phase 8, what was added
- `supabase/migrations/010_billing.sql`
  - `generate_bill(table_id, discount?)` (waiter/manager/admin): bills the current guest session = every non-cancelled order not yet billed. Calling it again
    refreshes the single open bill with later orders (one open bill per table, existing unique index). `discount` null keeps the current one; a discount needs
    manager/admin. Tax is recomputed at bill level on (subtotal - discount) using the restaurant's CGST/SGST rates, so a bill can differ from the sum of its
    orders' own tax by a few paise. Refuses while an online payment is in progress.
  - `void_bill` (manager/admin): open bills only, releases the orders so they can be re-billed.
  - `record_cash_payment` (floor staff): creates a succeeded cash payment stamped `recorded_by`, then settles. **Cash is the only method staff can confirm.**
  - `private.settle_bill`: bill -> paid, served orders -> completed, open "bill" requests -> resolved, table -> Cleaning and guest session ends.
  - Backend-only (service_role): `get_payable_bill(token)`, `record_pending_payment`, `finalize_online_payment` (idempotent; checks amount == payment == bill total,
    bill still open), `mark_payment_failed`. An online attempt "pending" for over 15 min is treated as abandoned and no longer blocks staff.
  - `get_session_bill(token)` for guests: state none (running tab) / open / paid (for 15 min after payment), merged item lines, `payment_pending`.
  - Guards: one succeeded payment per bill (unique index), closed bills immutable, completed payments immutable, card/UPI can't be succeeded without `verified_at` (existing check).
  - Broadcast `bill_changed` to the guest's table channel on bill/payment changes.
- Server (`server/`)
  - `services/razorpay.js`: HMAC checkout-signature and webhook-signature verification (timing-safe, validates both inputs' shape) + thin REST client.
  - `services/payments.js`: `start` (amount always read from the database, never the client), `verify` (signature + fetch payment from Razorpay, must be for this order,
    `captured` (or `authorized` then captured), method card/UPI only, amount from the gateway), `abandon`, `webhook`. Only then calls `finalize_online_payment`.
  - `routes/payments.js` (`/api/payments/config|start|verify|abandon|webhook`), `middleware/rateLimit.js`, raw-body mount for the webhook in `index.js`,
    refuses live keys unless `ALLOW_LIVE_PAYMENTS=true`, boots without keys (online payment simply disabled).
- Client
  - Guest `pages/customer/BillPage.jsx`: running tab -> "Request the bill"; open bill with receipt + Pay with UPI / card (Razorpay Checkout) + cash info; paid receipt.
    The UI never marks anything paid itself: after checkout it calls `/verify`, then re-reads `get_session_bill`. Print/save receipt.
  - `TableSessionContext` now holds `bill` / `refreshBill` (live via `bill_changed`). `lib/billing.js` (API + Razorpay script loader).
  - Staff `pages/staff/StaffBillingPage.jsx` + `hooks/useBilling.js`: Ready to bill (tables with unbilled orders), Open bills (view/print, record cash with change calculator,
    update bill when new orders arrive, discount + void for manager/admin, "guest is paying online" lock), Paid in last 24 h with receipts.
  - `components/billing/BillReceipt.jsx` (+ `PrintCopy` portal; `index.css` print rules show only the receipt, 80 mm wide).
  - Removed the old stub files `pages/customer/CustomerPages.jsx` and `pages/staff/StaffPages.jsx`.

## Verified (Phase 8)
- `supabase/tests/phase8-billing.test.mjs` (PGlite, 47 checks, all pass): role gates (guest/kitchen can't bill; waiter can't discount/void), totals and discount tax,
  merged lines, late orders join the same bill, browsers can't write bills/payments, finalize callable only by service_role, wrong amount/unknown order refused,
  pending payment blocks edits/cash, verified payment settles (orders completed, table Cleaning, session ended, bill request resolved), idempotent re-confirmation,
  different transaction refused, paid bill immutable, single success per bill, unverified card can't succeed, cash stamped with recorder, void + rebill,
  abandoned attempt doesn't block cash, late gateway confirmation for an already-paid bill refused, guest is broadcast `bill_changed`.
  (Found and fixed while testing: `broadcast_bill_change` referenced a column that `bills` doesn't have.)
- `server/test/payments.test.js` (node:test, 16 checks, all pass) with a fake gateway/database: signature accept/reject (found and fixed: a malformed non-hex signature
  used to throw instead of being rejected), amount comes from the DB, pending-order reuse, forged/other-order/failed/refunded/netbanking payments refused and never reach the database,
  authorized -> captured -> settled, DB refusal -> safe 409, malformed ids, webhook signature + altered body + ignored events.
- Regression: phase 5, 5B, 6, 7 database tests still pass with 010 loaded. `vite build` passes.
- Playwright (mocked Supabase, mocked server, stub Razorpay checkout): guest opens bill, UPI -> `start` -> checkout opened with only UPI enabled and amount 49350 ->
  `verify` -> screen switches to Paid only after the bill re-read says paid; staff: Generate bill with discount sends `generate_bill {p_discount: 20}`,
  short cash blocks confirm, change shown, Record cash sends `record_cash_payment`.
- **NOT verified:** real Razorpay (no network from the build sandbox): real order creation, real checkout, real webhook delivery, response field shapes
  (`order_id`, `status`, `method`, `amount` on the payment entity follow Razorpay's docs but were never called live). Also not verified: real Supabase
  (e.g. PostgREST accepting the `service_role` RPC calls, Realtime `bill_changed`), actual printing on a receipt printer.

## Local test checklist (Phase 8)
1. Run migrations 001-010. Set `server/.env` (Supabase URL + service-role key, Razorpay TEST keys) and `client/.env` (`VITE_API_URL=http://localhost:4000`). `npm run dev` in both.
2. Guest at a table orders; staff `/staff/billing` shows the table under Ready to bill; Generate bill (manager: try a discount). Guest's Bill tab flips from running tab to the bill live.
3. Guest pays with UPI `success@razorpay`: bill shows Paid, staff list moves it to Paid, table becomes Cleaning, guest's orders are completed.
4. Failure paths: close the Razorpay window (guest can retry), use a failing test UPI (`failure@razorpay`), pay on one phone while staff tries cash (cash must be blocked for 15 min).
5. Cash: second bill, staff Record cash with change calculator -> paid, receipt prints (browser print dialog shows only the receipt).
6. Webhook (optional, needs a tunnel): pay then close the page immediately; the bill should still settle via the webhook.
7. Run both test suites: `supabase/tests/phase8-billing.test.mjs` and `cd server && npm test`.

## Phase 7 (recap)
- `supabase/migrations/009_kitchen.sql`
  - `order_items.started_at / ready_at`, stamped by the database (browser values ignored).
  - `guard_item_status`: direct edits may only go pending -> preparing -> ready, and only while the order is pending/accepted/preparing.
  - `rollup_order_status` (security definer): **any line started -> order `preparing`** (so guests see "Being prepared" as soon as one station
    starts; this is deliberately "any", not "all", as the brief's literal "all preparing" would leave guests on "Accepted" while the tandoor is cooking);
    **all lines ready -> order `ready`**. Existing broadcast trigger (006) then pushes it to the guest.
  - `sync_items_to_order`: if a waiter/manager moves an order to ready/served/completed, its lines become ready so tickets leave the KDS.
  - `broadcast_request_change` -> event `request_changed` on the guest's table channel; `get_open_requests(token)` RPC for the guest buttons.
- Client
  - `lib/kitchen.js` (stations, thresholds `WARN_MIN=10`, `LATE_MIN=20`, `timerTone`, `formatTimer`, `buildTickets`: ticket = one order x one station).
  - `hooks/useKitchen.js` (live orders pending..ready incl. lines via `useLiveTable`, toast on new ticket, `advance(ticket,'preparing'|'ready')`).
  - `pages/kitchen/KitchenBoard.jsx` (columns New / Preparing / Ready for pickup, station chips with counts, a station cook is locked to their station,
    big tap targets, mm:ss timer, colour from order age: green < 10 min, amber, red >= 20 min; timer text counts cooking time once started).
    `KitchenPages.jsx` just re-exports it, `App.jsx` unchanged.
  - Guest: `components/customer/HelpSheet.jsx` (bell in the header -> bottom sheet: Call waiter / Water / Napkins / Request bill; buttons show
    "Requested" until staff resolve, live via `request_changed`), `guestApi.getOpenRequests/createRequest`, `TableSessionContext` now holds `requests`
    + `requestHelp`. The sheet is rendered in a portal because the sticky header's `backdrop-blur` otherwise traps `fixed` children (bug found in testing).
- A bill request also flips the table to "Bill requested" (existing RPC behaviour) and shows up on `/staff/requests`.

## Verified (Phase 7)
- `supabase/tests/phase7-kitchen.test.mjs` (PGlite, 25 checks, all pass): station cook sees only own lines, all-station cook sees all, other restaurant sees none;
  kitchen cannot change order status or other stations' lines; no skipping/reversing line status; forged `started_at` ignored; price edit denied;
  rollup to preparing and ready; guest broadcast sequence preparing -> ready; waiter-ready clears lines; cancelled order closed to the kitchen;
  request broadcast, `get_open_requests`, wrong token, resolve, bill flips table.
- Regression: phase 5, 5B and 6 tests still pass with 009 loaded.
- `vite build` passes. Playwright with mocked Supabase: tandoor cook is locked to Tandoor, tickets ordered with Late/Slow/On time colours, Start preparing and
  Mark ready send the right `order_items` PATCHes; guest bell -> Water sends `create_waiter_request`, button turns to "Requested" and is disabled.
- **NOT verified:** real Realtime delivery (mocks have no websocket), real kitchen login, multi-device timing, sound/tablet kiosk usage.

## Local test checklist (Phase 7)
1. Run migrations 001-009. Admin -> Team -> add a Kitchen user with station Tandoor, and another with no station.
2. Place an order with a tandoor item, a curry item and a drink from a guest link. Tandoor cook sees a ticket with only the tandoor item; the all-station
   user sees three tickets (one per station) for the same order.
3. Tandoor "Start preparing": guest's Orders tab flips to "Being prepared" live. Finish every station: guest flips to "Ready" and staff see it ready.
4. As waiter mark an order Ready from `/staff/orders`: its kitchen tickets disappear.
5. Guest bell -> Water: appears on `/staff/requests` instantly; staff "On it" then "Done": the guest button text updates, then becomes available again.

## Phase 6 (recap)
- `supabase/migrations/008_staff_guards.sql`
  - `guard_request_update` on `waiter_requests`: staff can't edit type/table/note, status only moves open -> acknowledged -> resolved;
    `resolved_by`/`resolved_at` are stamped by the database (cannot be forged).
  - `guard_order_cancel` on `orders`: cancelling a `preparing` order needs admin/manager (waiters can cancel pending/accepted).
  - Existing `guard_order_update` (from 002) still enforces the legal status chain and blocks amount edits.
- Client
  - `hooks/useLiveTable.js`: shared Realtime plumbing (Postgres Changes per table, debounced reload, reload on (re)connect and tab focus,
    20 s polling while the socket is down; exposes `live`).
  - `hooks/useStaffOrders.js` (last 24 h incl. items, optimistic `setStatus`, toast on new pending order, not on first load),
    `hooks/useStaffRequests.js` (open/acknowledged, `setStatus`, toast on new request), `hooks/useNow.js`.
  - `lib/orderFlow.js`: next-action map (Accept -> Start preparing -> Mark ready -> Mark served -> Complete), labels, `canCancel(role,status)`, `ago()`.
  - `components/staff/OrderCard.jsx`, `LiveBadge.jsx`.
  - `pages/staff/StaffOrdersPage.jsx` (status filter chips with counts, table-number filter, cancel confirm, empty/loading/error states),
    `StaffRequestsPage.jsx` (On it / Done; exports `RequestRow`), `StaffFloorPage.jsx` (table grid with status, active-order and request badges,
    selected-table activity panel: seated time, table status select, requests, orders this visit).
  - `StaffPages.jsx` now only holds the Billing stub (Phase 8). `App.jsx` routes `/staff`, `/staff/orders`, `/staff/requests` to the new pages.
- Role-based access: `/staff*` = admin, manager, waiter (kitchen redirected to `/kitchen`); RLS is the real enforcement.
- Guests see staff status changes automatically (the Phase 5A broadcast trigger fires on every status change).

## Verified (Phase 6)
- `supabase/tests/phase6-staff.test.mjs` (PGlite, 25 checks, all pass): waiter walks an order pending -> completed; skipping or reopening is denied;
  amounts can't be edited; kitchen role and other-restaurant staff can't see/update orders (RLS); waiter can't cancel a preparing order, manager can;
  request lifecycle, forged `resolved_by` ignored, db-stamped resolver, no reopen; waiter can change table status but not renumber it.
- `vite build` passes. Playwright with mocked Supabase + fake waiter session: order card renders with note, "Accept order" sends
  `PATCH orders {status:accepted}`, requests "Done" sends `PATCH waiter_requests {status:resolved}`, floor panel opens with seated time/orders/requests.
- **NOT verified:** real Realtime delivery to staff screens (the mock has no websocket, so only the reconnect/polling state was seen),
  real login with a Waiter account, multi-device behaviour.

## Local test checklist (Phase 6)
1. Run migrations 001-008. Admin -> Team -> create a Waiter. Sign in as the waiter in a second browser -> `/staff/orders`.
2. Open a table's guest link, place an order -> it must appear on `/staff/orders` within ~1 s with a "New order" toast and no refresh;
   badge shows "Live".
3. Accept -> Start preparing -> Mark ready -> Mark served -> Complete; the guest's Orders tab must follow each step live.
4. As waiter, "Cancel" must disappear/fail for a preparing order; as manager it works.
5. In SQL: `select public.create_waiter_request('<token>','water');` -> appears on `/staff/requests`; On it / Done work.
6. Turn off Wi-Fi briefly: badge shows "Reconnecting", polling continues; turning it back on restores "Live".

## Phase 5A (guest ordering, live status), recap
- `006_order_status_broadcast.sql`: triggers on `orders` call `realtime.send(..., private=false)` on channel
  `table:<sha256 of token>` (event `order_changed`). `get_table_session` returns `channel`.
- Client: `lib/guestApi.js`, `context/TableSessionContext.jsx` (token -> session, broadcast subscription, refetch on
  reconnect/focus, 15 s polling fallback), `hooks/useMenu.js`, `CustomerShell` (loading/invalid/not-configured states),
  `MenuPage`, `CartPage` (Place order; browser sends only ids + quantities, DB prices it), `OrdersPage`, `config/orderStatus.js`.

## Phase 5B (admin menu), what was added
- `007_menu_images_limits.sql`: bucket `menu-images` limited to 2 MB + jpeg/png/webp.
- `lib/menuImages.js` (validate/upload/remove; path `<restaurant_id>/<uuid>.<ext>`), `lib/menuValidation.js`,
  `hooks/useMenuAdmin.js` (load, category CRUD, dish save, optimistic availability toggle, delete),
  `components/menu/ItemFormModal.jsx` (photo preview, validation, rolls back an uploaded photo if the save fails,
  removes the replaced photo only after a successful save), `components/menu/CategoryManager.jsx`,
  `pages/admin/MenuAdminPage.jsx` (search, category chips, availability filter, loading/error/empty states, toasts,
  delete confirm). `AdminPages.jsx` no longer has the AdminMenu stub; `App.jsx` routes `/admin/menu` to the new page.
- Rules: category delete is blocked while it has dishes (RESTRICT, code 23001, handled); deleting a dish keeps past
  order lines (snapshot names, `menu_item_id` becomes null); only admin/manager can write (kitchen/waiter denied by RLS).

## Verified
- PGlite (in-process Postgres, stubbed auth/realtime): migrations 001-003, 005, 006 + seed run clean.
  5A: anon orders, cannot read orders, broadcasts correct. 5B: manager can add category/dish and toggle availability,
  duplicate category -> 23505, kitchen insert denied (42501), delete category with dishes blocked, ordered dish deletable
  with history kept, validation rules pass. (Found and fixed: restrict error code was 23001, not 23503.)
  Run: `supabase/tests/phase5-order-flow.test.mjs`, `phase5b-menu.test.mjs` (see supabase/README.md).
- `vite build` passes. Playwright run for 5A against mocked responses.
- **NOT verified:** a real Supabase project (Realtime websocket delivery, `realtime.send` signature on your version,
  actual Storage upload through the policy and bucket limits, the admin menu UI in a browser with real auth).
  Run the checklist below.

## Local test checklist
1. Supabase: run migrations 001-007 in order, seed/001, make an admin (seed/002). Realtime -> Settings -> "Allow public access" ON.
2. client/.env + server/.env as in supabase/README.md; `npm i && npm run dev` in client.
3. Guest flow: /admin/floor -> copy a table's QR link -> open in another tab -> order -> in SQL editor
   `update orders set status='preparing' where status='pending';` -> guest Orders tab updates without refresh.
4. Menu: /admin/menu -> add category, add dish with a photo (try a 3 MB file and a .gif: both must be rejected),
   toggle availability, check the guest menu shows "Unavailable today", delete a dish, edit and replace its photo.

## Not done / known gaps (updated)
- Guest-side "call waiter / water / napkins / bill" UI
  (RPC `create_waiter_request` exists). Phase 10 testing/deploy.
- Cart is in memory only (lost on reload), by design. Home's `/t/demo-token` link needs a real QR token.
- Category reordering is not in the UI (sort_order exists). Dish images are not resized client-side.

- No refunds UI (payments.status has `refunded`; a late payment on an already-closed bill is refused by the DB and must be refunded manually in the Razorpay dashboard).
- Split bills / partial payments / tips are not supported (one payment pays the whole bill).
- No GSTIN/invoice numbering rules or e-invoicing; receipt says TAX INVOICE with the bill number only.
- Staff cannot yet create orders on behalf of a guest, merge/move tables, or print KOTs. Sound alert for new orders is not implemented (toast only).
- Staff screens fetch 24 h of orders (max 200); no pagination or history search yet (analytics aggregates history in SQL; there is still no order-history search screen).

- KDS: no sound alert, no recall of a ready ticket, no per-station timing thresholds (single 10/20 min), no stock/86 button.
- Guest cannot cancel a request they made by mistake (staff resolve it).

- Analytics: no custom date range, CSV export, per-waiter or per-hour-of-week views, or timezone setting in the UI; no comparison to the previous period.

## Prompt to continue
"Continue Zaika from HANDOFF.md. Phase 10 code is complete. I have now deployed to a real Supabase project and Razorpay test account. Here is what I see: <paste errors / screenshots>.
Help me fix real-service differences (Realtime channels, realtime.send signature, Storage policies, PostgREST calls, Razorpay payload shapes), keeping existing code and tests passing."
