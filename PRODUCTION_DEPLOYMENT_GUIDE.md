# SpotEarn production deployment guide

This guide prepares deployment but does not authorize or perform production data migrations or real-money transactions.

## Prerequisites

- Node.js 20+, npm 10+
- MongoDB Atlas replica set or sharded cluster with transactions enabled (required for financial writes)
- Optional Redis (`REDIS_URL`) for distributed locks/socket adapter
- Self-hosted YouPI-PG payment API + checkout portal behind HTTPS with merchant ID/public key/webhook secret
- Optional Cloudinary, MSG91/Twilio, Sentry/OTel
- Vercel project for `client/`
- Render account (demo) or AWS account + Terraform/ECS (production path)

Never commit `.env` or credentials. Use platform secret stores.

## Local development

```bash
npm install
npm run dev
```

- Client: http://localhost:5173
- API: http://localhost:4000
- Health: `/api/health`
- Without `MONGODB_URI`, an in-memory MongoDB replica set is used and resets on restart.

Demo OTP: `123456`  
Host `9876543210` · Driver `9123456789` · Admin `9000000000`

## Environment

Copy `server/.env.example` to `server/.env` for server overrides. Required production values:

```text
NODE_ENV=production
MONGODB_URI=mongodb+srv://...
JWT_SECRET=<32+ random chars>
CLIENT_ORIGIN=https://your-vercel-domain
REDIS_URL=rediss://...
YOUPI_ENABLED=true
YOUPI_API_URL=https://pay-api.example.com
YOUPI_CHECKOUT_URL=https://pay.example.com
YOUPI_MERCHANT_ID=...
YOUPI_MERCHANT_KEY=...
YOUPI_WEBHOOK_SECRET=...
SEED_DEMO=false
RUN_JOBS=true
QUEUE_MODE=auto
DEMO_VIEWERS=false
# Integer monetary rules (defaults shown).
PLATFORM_COMMISSION_BPS=1200
GST_BPS=1800
OVERSTAY_UNIT_PAISE=5000
PAYOUT_MIN_PAISE=10000
PAYOUT_PROVIDER=manual
# Production auth/payment guards. Do not enable the demo overrides in production.
ALLOW_MOCK_OTP=false
ALLOW_MOCK_PAYMENTS=false
ALLOW_LEGACY_ADMIN_AUTH=false
EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASS=...
SMTP_FROM=SpotEarn <no-reply@example.com>
ADMIN_AUTH_MODE=oidc
OIDC_ISSUER=https://your-domain.auth.region.amazoncognito.com
OIDC_AUDIENCE=...
OIDC_JWKS_URI=https://...
OIDC_CLIENT_ID=...
OIDC_CLIENT_SECRET=...
OIDC_GROUPS_CLAIM=cognito:groups
OIDC_REQUIRED_AMR=mfa
ADMIN_REDIRECT_URI=https://api.example.com/api/admin/auth/callback
ADMIN_SESSION_SECRET=...
WEB_PUSH_PUBLIC_KEY=...
WEB_PUSH_PRIVATE_KEY=...
WEB_PUSH_SUBJECT=mailto:ops@example.com
```

Optional: `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET`, `MSG91_AUTH_KEY/TEMPLATE_ID` or Twilio, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `ACCESS_TOKEN_TTL=15m`, `REFRESH_TOKEN_TTL_DAYS=30`.

Production startup fails fast if Mongo, JWT, or client origin is invalid. MongoDB must support transactions; production startup rejects a standalone deployment. `/api/health` returns 503 when the DB is down or transactions are unavailable and reports `transactions:true` when ready.

## YouPI-PG setup

1. Start YouPI payment API and checkout portal; put both behind HTTPS.
2. Create the merchant; copy merchant ID and public checkout key.
3. Set the webhook URL to `https://<spotearn-api-host>/api/payments/youpi/webhook`.
4. Set the webhook secret in SpotEarn only.
5. Ensure the proxy forwards the raw webhook body unchanged.
6. Use a tunnel/ngrok for local webhook testing.
7. Read `docs/youpi-integration.md`. YouPI is experimental; validate low-value sandbox payments and manual reconciliation. Do not claim certified settlement.

## Database/migrations

- Atlas: use a dedicated database/user, TLS, IP/VPC access, backups, and a replica set/sharded cluster so transactions work.
- Start once to create indexes, then run the normalization and money migrations:

```bash
npm run migrate:normalize --workspace server
npm run migrate:money --workspace server -- --dry-run
npm run migrate:money --workspace server -- --apply --confirm --report=migration-reports/apply.json
npm run migrate:money --workspace server -- --dry-run
```

- `migrate:money` defaults to a dry run, backfills missing paise fields, verifies rupee/paise agreement, checks booking totals and ledger balance, and reports duplicate escrow payments. Applying requires `--confirm` and is idempotent; the final dry run must report no pending patches or mismatches.
- Back up first and retain the migration report. Do not run destructive migrations against production without authorization. Follow `docs/runbooks/OPERATIONS.md` for Atlas, backup/DR, YouPI, Cognito, queue, push, SMS, and Cloudinary steps.
- Existing Razorpay-era payments remain readable but Razorpay is no longer an active provider.

## Render (demo/staging)

1. Deploy with `render.yaml` (root `server`).
2. Set `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`; keep `SEED_DEMO=true` only for demo.
3. Keep `YOUPI_ENABLED=false` until gateway credentials are ready.
4. Verify `/api/health` is 200, `memoryMode:false`, and `transactions:true`.
5. Deploy `client/` to Vercel with `VITE_API_URL` and `VITE_SOCKET_URL`.

## Vercel

- Root directory `client/`
- Build command `npm run build`
- Output `dist`
- Env: `VITE_API_URL=https://<api-host>`, `VITE_SOCKET_URL=https://<api-host>`
- SPA rewrite is in `client/vercel.json`; PWA manifest/service worker are generated.

## AWS/Terraform path (not executed in this pass)

`infra/terraform/` provisions VPC, ECS Fargate API/realtime/worker, ALB, ElastiCache, ECR, IAM, logs. It requires:

- S3/DynamoDB Terraform backend
- ACM/HTTPS listener (not included; add before production)
- Atlas private connectivity
- Cognito admin SSO (not yet implemented)
- YouPI/Mongo/JWT/Cloudinary/SMS secret ARNs
- GitHub OIDC deploy role

Run `terraform fmt`, `terraform validate`, and `terraform plan` in a sandbox account before apply. The manual `.github/workflows/deploy.yml` builds/pushes the server image and rolls ECS.

## Worker

The separated worker entry is:

```bash
npm run worker --workspace server
```

It currently runs the existing cron job runner. In AWS, set `RUN_JOBS=false` on API/realtime and `true` on the worker. BullMQ/outbox is not yet wired.

## Tests

```bash
npm run typecheck
npm test
npm run build
npm run test:qa
node scripts/release-check.mjs
```

`test:qa` starts both services and runs API/realtime/monthly/host-admin/hero/scroll/dropdown/UI/axe/responsive checks. Set `CHROME_PATH` if Chrome is not in a standard location.

## Deployment order

1. Back up Atlas.
2. Provision Redis/YouPI/provider credentials.
3. Deploy API/worker/realtime with production env.
4. Verify `/api/health`.
5. Configure YouPI webhook; send a test delivery.
6. Run migrations/backfill.
7. Deploy Vercel client.
8. Run smoke booking/wallet + YouPI sandbox flow.
9. Verify logs/alerts/backups.
10. Canary release; monitor errors, 429s, webhook failures, ledger reconciliation.

## Rollback

- Vercel: promote previous deployment.
- ECS: roll back to prior task definition.
- Disable `YOUPI_ENABLED` to stop new gateway sessions; do not delete reconciled payments.
- Restore Atlas from backup only with explicit approval and verified restore plan.

## Troubleshooting

- **App fails at startup:** missing/invalid production env; check the fail-fast message.
- **Health 503:** DB disconnected.
- **YouPI hidden:** capabilities false; set `YOUPI_ENABLED` and credentials.
- **Webhook 401/409:** signature/raw body/timestamp/amount/UTR mismatch.
- **Observed forever:** bank reconciliation not complete; do not credit manually.
- **429 in QA:** stale server or rate limits; QA runner overrides limits, clean stale processes.
- **Mongo fassert locally:** low disk or stale `mongo-mem-*` dirs; free disk and clean temp.
