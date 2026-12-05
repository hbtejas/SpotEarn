# SpotEarn

Your empty parking should earn for you.

SpotEarn is a real-time parking-sharing marketplace. The repository currently contains two apps:

- **Challenge app (`web/` + `supabase/`):** Bengaluru-only Supabase/Postgres/RLS/Edge Functions, Razorpay TEST, English UI, Sarvam-inspired light blue/green/orange design using the SpotEarn mark, PWA, careers page, Gov dashboard, and pilot page.
- **Legacy app (`client/` + `server/`):** Express/Mongo implementation retained as a fallback; see its existing quick start below.

## Challenge app quick start

1. Copy `web/.env.example` to `web/.env.local` and set `VITE_SUPABASE_URL` plus `VITE_SUPABASE_ANON_KEY`.
2. Install root workspaces and start the challenge app:

```bash
npm install
npm run dev:web
```

- Challenge app: http://localhost:5174
- Supabase migrations, RLS, demo seed, Edge Function secrets, test phone numbers, Razorpay TEST, and Vercel same-origin proxy setup: `docs/SUPABASE_CHALLENGE.md`.
- The publishable/anon key is intended for browser use. Never put the Supabase service-role key, Razorpay secret, or database password in `VITE_*` variables or Git.
- The challenge app only serves Bengaluru. The legacy app may retain its own older demo data.
- Supabase project URL/publishable key alone cannot apply schema migrations or deploy Edge Functions; use a Supabase CLI access token and project DB password locally, or the Dashboard SQL/Functions editor.

## Legacy app quick start (local)

```bash
npm install
npm run dev
```

- Client: http://localhost:5173
- Server: http://localhost:4000 (health: `/api/health`)
- MongoDB: if `server/.env` does not define `MONGODB_URI`, the server boots an in-memory
  replica set automatically (data resets on restart). Point `MONGODB_URI` at an Atlas
  cluster, or a local MongoDB replica set (a standalone `mongodb://localhost` is not
  sufficient because financial writes require transactions).
  The first in-memory start downloads the MongoDB binary (~600 MB) into the
  `mongodb-memory-server` cache; subsequent starts are fast.

Seed data is created automatically on the first empty start. To force a reseed:

```bash
npm run seed --workspace server -- --force
# or: npm run seed (skips when users exist)
```

## Demo accounts (OTP 123456)

| Role   | Phone      |
| ------ | ---------- |
| Host   | 9876543210 |
| Driver | 9123456789 |
| Admin  | 9000000000 |

Use the quick-login buttons on the auth page. Google login is mocked. Payments use wallet
balance and the self-hosted YouPI-PG UPI checkout; YouPI is experimental. No real SMS, KYC
or money moves in the default local demo unless YouPI/credentials are configured.
See [`docs/youpi-integration.md`](docs/youpi-integration.md).

Demo tooling:
- Guard console (no login): http://localhost:5173/guard
- Admin dashboard: http://localhost:5173/admin (requires the admin login above)

## What's inside

```
server/   Express + Mongoose + Socket.io API, booking engine, cron jobs, seed
client/   React + Vite + TypeScript + Tailwind + Framer Motion + Leaflet + PWA
```

Key flows:

- **Search:** map/list, filters (vehicle type, covered, CCTV, EV, price, radius,
  monthly-only), live viewer counts, spots vanish for everyone the moment they are
  booked or unlisted (Socket.io rooms per city/spot).
- **Booking:** hourly (min 1h), full day (10–18), monthly; live price breakdown
  (base + 12% fee + 18% GST on the fee); 5-minute hold with countdown; wallet or
  YouPI UPI/QR checkout; QR entry pass + 4-digit gate OTP. Fulfillment waits for a
  reconciled YouPI settlement, never a browser callback.
- **Host:** big animated LISTED/NOT LISTED toggle, smart schedule (auto list/unlist),
  bulk capacity listings for buildings with night mode, earnings chart with count-up
  and confetti, wallet + payouts + transactions.
- **Gate:** guard scans QR (camera) or types token + OTP; verified state goes green
  for everyone instantly; offline verifications queue locally and sync later.
- **Ops:** no-show auto-cancel with 50% refund, overstay ₹50 per 30 min, host early
  return with 30-minute vacate window, refunds (100% >2h, 80% <2h, host-cancel 100%),
  reviews, disputes, admin approvals/blocking/revenue.

### Money model

Driver pays `base + 12% fee + 18% GST on the fee`. The host keeps the full base
(`hostEarning = base`); the platform keeps the fee and remits GST. Example on ₹150:
fee ₹18, GST ₹3.24, driver total ₹171.24, host receives ₹150.

## UI system

The interface uses a JustPark-first marketplace structure with CRED-style editorial scale: a light
mint canvas, white surfaces, black editorial bands, one green accent, soft radii, and restrained
motion. Poppins handles headings and UI labels, Nunito Sans handles body copy, and Times New Roman
is reserved for editorial emphasis. Tokens live in `client/tailwind.config.js` and
`client/src/lib/design-tokens.ts`; the shared primitives and their focus/disabled/error states live
in `client/src/components/ui.tsx`. The app is intentionally light-only. The public hero uses a
CSS 3D/Framer Motion parking-lot diorama (no WebGL or new dependencies) with reduced-motion
and touch-device fallbacks. The SpotEarn mark is an inline SVG reused across the app, favicon,
and PWA icons.

## Production scale setup

The repo now contains the first production-scale foundation:

- `infra/terraform/` provisions the AWS Mumbai VPC, ECS Fargate services (API, realtime, worker), ALB, multi-AZ ElastiCache Redis, ECR, IAM, and logs. Atlas is external and must be connected with a private endpoint/peering.
- `server/src/migrations/normalize.js` (`npm run migrate:normalize --workspace server`) backfills City/Locality/Building references using the expand–contract strategy; new and bulk listings now create and link these records automatically.
- `server/src/migrations/money-paise.js` (`npm run migrate:money --workspace server -- --dry-run|--apply --confirm`) backfills canonical integer-paise money fields, verifies booking/ledger totals, writes optional `--report=` evidence, and is idempotent. Legacy rupee fields remain compatibility mirrors.
- Wallet, escrow, refund, release, payout, dispute, top-up, and YouPI fulfillment mutations run in MongoDB transactions with conditional claims and idempotent job handling. Production requires a replica set/sharded cluster; the health endpoint reports `transactions`.
- Organization/building membership scope, guard-device binding, socket booking-room authorization, and dispute IDOR protections are enforced for hosts, managers, finance, support, and admins.
- BullMQ workers replace cron when `REDIS_URL` is set (`QUEUE_MODE=auto`); deterministic repeat jobs use the existing atomic services, with a local cron fallback.
- Web Push subscriptions, PWA push handling, Profile opt-in, VAPID capability gating, and notification delivery are implemented. Generate local keys with `npm run generate:vapid`; production should use managed VAPID secrets.
- Admin OIDC/Cognito login (PKCE, JWKS, MFA/group checks), finance payout approval/settlement/reversal, structured JSON logs, request metrics, optional Sentry, and expanded health flags are implemented.
- Phone OTP remains primary; optional email/password uses scrypt hashing, hashed single-use verification/reset tokens, lockout, session revocation, and an HttpOnly refresh cookie. Production requires SMTP; local/test use capture.
- Participants can download a printable GST/fee receipt; drivers can save favorites and saved-search alerts; guards can verify exit evidence; admins can inspect and operate financial reconciliation and payouts.
- `server/src/redis.js` enables distributed spot locks and the Socket.io Redis adapter when `REDIS_URL` is set; local mode falls back to Mongo locks.
- Rotating refresh sessions (`/api/auth/refresh`, `/api/auth/sessions`, `/api/auth/logout`) and RBAC permissions are implemented. Access tokens default to 7 days locally and 15 minutes in production.
- Idempotency keys protect booking mutations; a double-entry ledger records confirmations, releases, refunds, and payouts.
- Admin mutations write AuditEvent records and expose `/api/admin/audit`.
- `/api/uploads/sign` signs Cloudinary uploads when credentials exist; Add Spot/Bulk fall back to local previews when uploads are not configured.
- City/Locality/Building discovery endpoints are available at `/api/cities`, `/api/cities/:id/localities`, and `/api/buildings/:id`.
- `load/k6-search-hold.js` defines k6 search/hold scenarios with endpoint p95 thresholds.
- `playwright.config.ts` and `e2e/smoke.spec.ts` cover Chromium, Firefox, WebKit, and mobile Chrome; `npm run test:cross-browser`.
- `scripts/lighthouse-audit.mjs` writes a production Lighthouse report to the ignored `reports/` directory; `npm run audit:lighthouse`.
- `.github/workflows/deploy.yml` builds and rolls the ECS services via GitHub OIDC.

Before enabling real production, configure AWS OIDC/ECR/Terraform backend, Atlas private connectivity and backup/PITR, Redis auth, MSG91/Twilio (with India DLT approval), YouPI-PG URLs/merchant ID/webhook secret, Cloudinary, VAPID web-push keys, Sentry/OTLP if used, and the OIDC admin SSO provider. `SEED_DEMO=false` and `ALLOW_MOCK_*`/`ALLOW_LEGACY_ADMIN_AUTH` disabled are required for production. Execute the money migration with backup and `--confirm`, and follow `docs/runbooks/OPERATIONS.md`. YouPI-PG is experimental and must not be treated as a certified payment provider.

## Testing and QA

```bash
npm run typecheck
npm test
npm run build
```

One-command full release QA (starts both services and runs every browser/API check):

```bash
node scripts/qa-final.mjs
```

Or run individual checks (require a running app and Chrome; set `CHROME_PATH` if Chrome is
installed in a non-standard location):

```bash
node scripts/hero-audit.mjs
node scripts/scroll-audit.mjs
node scripts/ui-smoke.mjs
node scripts/booking-ui.mjs
node scripts/axe-audit.mjs
node scripts/axe-extra.mjs
node scripts/responsive-audit.mjs
node scripts/release-check.mjs
```

Cross-browser and performance checks:

```bash
npx playwright install chromium firefox webkit
npm run test:cross-browser
npm run audit:lighthouse
npm run test:load:smoke   # local k6 smoke; p95 threshold
npm run test:load         # full k6 profile against staging
```

`npm test` runs pricing, money, infrastructure, API/integration, payout, authorization/RBAC, admin-auth, Socket.io, migration, and YouPI tests. `npm run test:client` runs Vitest/React Testing Library component tests.

### Continuous integration

`.github/workflows/ci.yml` runs on GitHub: install, typecheck, build, production audit, money migration
dry-run, all tests, Docker image build, Chrome setup, full browser QA, Playwright browser install, and
cross-browser smoke. It does not deploy.

Manual realtime smoke test: open two browsers, log in as host in one and driver in the
other. Toggle a spot off (host) and watch it disappear for the driver; place a hold as
the driver and confirm the QR/OTP pass; check in from `/guard` with the OTP and see the
green state in the driver's tab; check out and watch the host's earnings chart update.

## Deployable demo (Vercel + Render + Atlas)

1. **Atlas:** create a free M0 cluster, a database user, and allow access from Render
   (`0.0.0.0/0` only for a public demo). Copy the `mongodb+srv://…` URI.
2. **Render:** deploy with `render.yaml`. Set `MONGODB_URI`, a random `JWT_SECRET`
   (32+ characters), and `CLIENT_ORIGIN` to the final Vercel URL. The blueprint sets
   `NODE_ENV=production`, `SEED_DEMO=true`, `DEMO_VIEWERS=false`, `RUN_JOBS=true`, and
   `MOCK_OTP=123456`. The server fails fast if production vars are missing and
   `/api/health` returns 200 only when MongoDB is connected.
3. **Vercel:** import the repo with root directory `client/`. Add `VITE_API_URL` and
   `VITE_SOCKET_URL` pointing at the Render URL, then deploy. The SPA rewrite and PWA
   manifest are preconfigured.
4. **Verify:** run the guest quick search, sign in with a demo account, and complete
   booking → QR/OTP → checkout. Confirm Render `/api/health` reports `status: "ok"`
   and `memoryMode: false`.
5. **Blank app:** set `SEED_DEMO=false` before first start to skip demo data.

Local development needs no `.env`: it uses an in-memory MongoDB replica set and seeds
demo data automatically. Mock OTP and mock payments are intentional for the demo.

Environment templates: `server/.env.example`, `client/.env.example`.
