# SpotEarn Bengaluru Supabase challenge app

The new challenge application lives in `web/` and `supabase/`. The existing Express/Mongo application remains under `client/` and `server/` as a fallback and is not the challenge app.

## Local web setup

1. `web/.env.local` is ignored by Git. It contains only the supplied Supabase project URL and publishable key.
2. Start the challenge UI:
   ```bash
   npm install
   npm run dev:web
   ```
3. Open `http://localhost:5174`.

The UI can build without Supabase secrets, but live data/actions require the database migrations and Edge Functions to be deployed. If the project is not migrated, public lists will be empty or show configuration errors instead of fabricated inventory.

## Required Supabase project setup

The provided publishable key is intended for browser use. It cannot create tables, set Auth test numbers, deploy Edge Functions, or write privileged seed data. The direct database URL containing `[YOUR-DATABASE-PASSWORD]` is a template, not a usable connection string. The latest URL hostname supplied in chat does not match the project reference embedded in the supplied JWT-style anon/service credentials; use the URL whose project ref matches the key. A service-role key was exposed in chat and must be rotated in Supabase before any server-side deployment. Do not copy that exposed value into `.env`, Vercel, or this repository.

Keep these values in a local secret manager or Supabase/Vercel project settings. Never commit them:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` / publishable key
- `SUPABASE_SERVICE_ROLE_KEY` (server-only, never `VITE_*`)
- `SUPABASE_DB_PASSWORD` or a valid direct connection URL
- `SUPABASE_ACCESS_TOKEN` for Supabase CLI deploy operations
- `APP_ORIGIN` set to the deployed Vercel origin
- `AUTH_COOKIE_SECRET` (random, long secret)
- `CRON_SECRET` (random secret)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (Supabase Edge Function secrets only)

### Migrate and seed

With the Supabase CLI installed and authenticated:

```bash
npx supabase login
npx supabase link --project-ref xirejvezbexzytkhzeaj
npx supabase db push
npx supabase functions deploy auth
npx supabase functions deploy payments
npx supabase functions deploy razorpay-webhook
npx supabase functions deploy scheduled
npx supabase functions deploy photos
npx supabase functions deploy health
```

`supabase db push` includes `202612051300_careers_and_capacity.sql`, which creates the write-only SDE Intern application table, its rate-limited `submit_career_application` RPC, and inventory indexes. Until it is applied, `/careers` reports that submissions are unavailable instead of claiming success.

Set server-only Edge secrets using `npx supabase secrets set NAME=value`. Do not paste the service-role key or Razorpay secrets into source files, Vite environment variables, chat, or a committed `.env`.

Seed demo profiles/spots/bookings with:

```bash
SUPABASE_URL="https://xirejvezbexzytkhzeaj.supabase.co" SUPABASE_SERVICE_ROLE_KEY="<server-only key>" node supabase/seed/seed.mjs
```

The seed is Bengaluru-only: Koramangala, HSR Layout, Indiranagar, Bellandur, MG Road, and TechPark Bellandur. Test auth numbers are seeded as profiles, but the phone test-number/OTP configuration must also be set in the Supabase Auth Dashboard.

## Supabase Auth demo configuration

In the demo Supabase project:

- Set JWT expiry to 3600 seconds.
- Enable refresh-token rotation and reuse detection.
- Configure test phone numbers `+919123456789`, `+919876543210`, `+919000000001`, `+919000000002`, and `+919000000004` with OTP `123456`.
- The fixed OTP is only for configured test numbers. Never configure a fixed OTP for all users or real production numbers.
- Real phone delivery requires a funded SMS provider (for example Twilio/MessageBird) and is not free-tier-only.

The Vercel `/api/*` proxy forwards auth/payment calls to Supabase Edge Functions so the `HttpOnly; Secure; SameSite=Strict` refresh cookie is same-origin from the browser’s perspective. Keep the Supabase project URL and `APP_ORIGIN` aligned. Do not relax cookie policy to `SameSite=None` to hide proxy errors.

## Razorpay TEST setup

- Configure Razorpay TEST key ID, key secret, and webhook secret as Supabase Edge secrets.
- Point the Razorpay webhook to `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook` and subscribe to `payment.captured`.
- Confirm `/api/payments/capabilities` reports `razorpayConfigured:true` before enabling the Razorpay button.
- Only server-side Edge Functions create orders, verify the provider payment status/signature, process webhooks, and fulfill bookings/wallet top-ups.
- Razorpay TEST mode does not move real funds. Live processing requires Razorpay business verification/KYC and live credentials.

## Vercel deployment

- Create a Vercel project with root directory `web/`.
- Configure Vite public variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE=/api`.
- Configure serverless proxy variable `SUPABASE_URL` and `APP_ORIGIN` in the Vercel server environment.
- Keep `SUPABASE_SERVICE_ROLE_KEY`, cookie secret, cron secret, Razorpay secrets, and any SMS credentials out of `VITE_*` variables.
- Review `web/vercel.json` CSP against the chosen Supabase region, Razorpay Checkout, map tiles, and photo host before deploy.
- Use HTTPS. The PWA and secure cookies must not be tested on a non-local HTTP hostname.

## Local Supabase and tests

A fully local Supabase stack uses the Supabase CLI and Docker (`npx supabase start`). Docker is not present in the current environment, so migrations/RLS/Realtime cannot be exercised locally here. A separate hosted test project is recommended for destructive RLS tests. Never run reset/seed tests against the jury demo project.

Commands:

```bash
npm run typecheck:web
npm run build:web
npm run test:web
npm run test:cross-browser
npm run audit:lighthouse
npx supabase test db
```

## Backup and free-tier limitation

Managed daily backups and Point-in-Time Recovery are not available on the Supabase free tier. Use scheduled encrypted logical exports (`pg_dump`) to private storage, test restoration into a separate project, and clearly label PITR as requiring a paid plan. Do not claim PITR is enabled unless the project plan confirms it.

## Known external limits

- Supabase hosted project migrations, Auth test-number setup, Edge secrets, and Vercel deploy need project owner access.
- The publishable key alone cannot apply schema or seed service-role data.
- Razorpay test credentials are not present in this repository; until added to Supabase secrets, Razorpay Checkout remains disabled and the app uses demo/wallet paths only.
- SMS delivery and live Razorpay processing incur external provider setup/costs.
- Free-tier resources can pause or rate-limit; challenge demo is not a real-money production launch.
