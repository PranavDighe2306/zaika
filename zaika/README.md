# Zaika

Restaurant management: guests order from a QR code at the table, staff run orders and billing, the kitchen works from a live ticket board,
and admins see analytics. React + Vite + Tailwind (client), Express (server), Supabase (Postgres, Auth, Realtime, Storage).

## Surfaces
| Path | Who | What |
|---|---|---|
| `/t/<token>` | Guests (no login) | Menu, cart, live order status, call waiter / water / napkins, bill, pay (test mode) |
| `/staff` | admin, manager, waiter | Live orders, requests, floor, billing and cash |
| `/kitchen` | admin, manager, kitchen | Tickets per station with timers; cooks only see their station |
| `/admin` | admin, manager | Analytics, floor and QR codes, menu with photos, team (admin only) |

## How it is secured
- Browsers use the anon key only. Row Level Security decides every read and write; role checks live in the database (`private.has_role`).
- Guests never touch tables directly. They call a handful of security-definer functions keyed on the table's QR token.
- Guest live updates use Realtime Broadcast on a channel derived from the token's hash. Staff use Postgres Changes.
- Bills and payments are write-protected for browsers. Staff call `generate_bill`, `void_bill`, `record_cash_payment`.
  Online payments (Razorpay test mode) are verified by the Express server, which alone holds the service-role key and Razorpay secrets.
  A bill is marked paid only after the server verifies the signature and fetches the captured payment from the gateway.
- Revenue and analytics are computed in SQL (`get_analytics`), only for admin/manager of that restaurant.

## Run locally
```bash
# client (http://localhost:5173)
cd client && cp .env.example .env && npm install && npm run dev
# server (Node >= 22.9; http://localhost:4000/api/health)
cd server && cp .env.example .env && npm install && npm run dev
```
Database: run `supabase/all_migrations.sql` once in your Supabase SQL editor, then see `supabase/README.md`.

## Tests
```bash
cd supabase/tests && npm install && npm test   # all database tests (in-process Postgres) + server tests
cd client && npm install && npx playwright install chromium && npm run test:e2e   # browser smoke tests, mocked backend
```
These do not exercise a real Supabase project or Razorpay. Do a manual pass on real services before going live (see `DEPLOYMENT.md`).

## Layout
- `client/` React app. `client/e2e/` browser smoke tests
- `server/` Express API (payments, staff admin). `server/test/` unit tests
- `supabase/` migrations, seed data, tests
- `DEPLOYMENT.md` hosting and go-live checklist. `HANDOFF.md` project state and next steps
