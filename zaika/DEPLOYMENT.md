# Deploying Zaika

Order matters: database, then server, then client, then Razorpay webhook.

## 1. Supabase
1. Create a project. In **SQL Editor** paste and run `supabase/all_migrations.sql` once (it is migrations 001-012 joined in order; regenerate with `cat supabase/migrations/0*.sql` if you edit one). If it errors, the message names the failing statement.
2. Run `supabase/seed/001_sample_restaurant.sql` (sample restaurant; required by the next script). Create your user under **Authentication > Users > Add user** (tick Auto Confirm), put that email into `supabase/seed/002_make_admin.sql` and run it. Then turn **off** "Allow new users to sign up" (Authentication > Sign In / Providers).
3. **Auth > URL configuration**: set Site URL to your client URL; add it to Redirect URLs.
4. **Realtime**: in Realtime > Settings leave **"Allow public access" ON** (guests are anonymous and use public channels). Migration 001 already adds the staff tables to the `supabase_realtime` publication.
5. **Storage**: bucket `menu-images` is created by migration 004/007 (public read, staff write, 2 MB, jpeg/png/webp).
6. Keys: Project settings > API. The **anon** key goes to the client. The **service_role** key goes ONLY to the server. Never in the client or git.
7. Set the restaurant's timezone if not India: `update restaurants set timezone = 'Europe/London' where id = '...';`

## 2. Server (Render / Railway / Fly, Node >= 22.9)
- Root directory `server`, build `npm install`, start `npm start`.
- Env: `CLIENT_ORIGIN` (exact client URL, no trailing slash; CORS allows only this), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `TRUST_PROXY=1` (so rate limits see real client IPs). `PORT` is usually set by the host. Leave `ALLOW_LIVE_PAYMENTS` unset.
- Check: open `https://<server>/api/payments/config` (should answer JSON `{enabled, testMode}`).

## 3. Client (Vercel / Netlify / Cloudflare Pages)
- Root `client`, build `npm run build`, output `dist`. Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL` (the server URL).
- `vercel.json` and `public/_redirects` already rewrite all paths to `index.html`, so `/t/<token>`, `/staff`, `/kitchen`, `/admin` work on refresh.
- QR codes encode the client's origin: generate/print them AFTER the production domain is final (Floor & tables page).
- Vite bakes env vars in at build time: redeploy after changing them.

## 4. Razorpay webhook
Dashboard (Test Mode) > Webhooks > add `https://<server>/api/payments/webhook`, events `payment.captured` and `order.paid`, secret = `RAZORPAY_WEBHOOK_SECRET`.

## 5. Production checklist
- [ ] Test the full flow on the deployed URLs: scan QR on a phone, order, kitchen marks ready, staff bills, guest pays by test UPI/card, Analytics updates.
- [ ] Service-role key exists only in server env. `grep -r service_role client/` finds nothing.
- [ ] Admin account has a strong password; email confirmation on; remove any demo staff.
- [ ] `TRUST_PROXY=1` is set on the server host.
- [ ] Going live with payments: complete Razorpay KYC, swap to `rzp_live_` keys AND set `ALLOW_LIVE_PAYMENTS=true`, create a LIVE webhook with its own secret,
      make one small real payment and refund it. Refunds are manual in the Razorpay dashboard (no UI yet).
- [ ] Supabase backups (paid plan: PITR). Free plan pauses after inactivity.
- [ ] Not verified anywhere yet: real Supabase Realtime delivery, Storage upload, real Razorpay. Do the first bullet before opening to customers.

## 6. Verify the deployment
`SUPABASE_URL=... SUPABASE_ANON_KEY=... API_URL=https://<server> node scripts/check-live.mjs` checks, with the public key only, that anon cannot read private tables or call staff/payment functions and that the server answers. Then do the manual pass: staff login, place a test order from a phone, watch it appear live, upload a dish photo, pay with a Razorpay TEST UPI/card.
