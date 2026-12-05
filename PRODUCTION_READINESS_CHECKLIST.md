# SpotEarn production readiness checklist

Date: 2026-12-01
Branch: `release/staging-hardening`

## Passed

- [x] Production build succeeds on Vite 8 + PWA 2 (`npm run build`).
- [x] 67 automated backend tests and 1 React component test pass.
- [x] Full browser regression passes (`npm run test:qa`): **FULL QA: PASS**.
- [x] Cross-browser Playwright: 8/8 Chromium/Firefox/WebKit/mobile Chrome.
- [x] Axe WCAG: 0 violations on the audited route matrix.
- [x] Responsive: 0 document overflow at 320/360/390/768/1440.
- [x] Scrolling: sticky headers, anchors, no horizontal drift/long tasks, paused offscreen/touch animations.
- [x] Hero CTA above fold; no Hindi; favicon SVG/PNG/ICO; targeted homepage refresh.
- [x] Production dependency audit: 0 vulnerabilities.
- [x] Lighthouse production preview: Performance 86, Accessibility 100, Best Practices 100, SEO 92.
- [x] Local k6 smoke: 290 requests, 0 failed, nearby p95 86.14 ms.
- [x] Local BullMQ/Redis mode verified with completed repeat jobs and Redis realtime adapter.
- [x] Local VAPID capability enabled (`pushEnabled:true`).
- [x] Health endpoint, transaction check, production config fail-fast, blank-seed check, queue/payment/OTP/admin/push mode flags.
- [x] JWT refresh rotation/revocation; blocked-account checks.
- [x] Optional email/password auth, hashed verification/reset tokens, lockout, HttpOnly refresh cookie, booking receipts, exit evidence, favorites, and reconciliation report.
- [x] YouPI HMAC raw-body verification, timestamp, replay/UTR idempotency; observed/reconciled separation.
- [x] Request IDs, sanitized 500s, API/payment rate limits, structured logs, metrics, optional Sentry.
- [x] Canonical integer paise, exact refund allocation, transactional money mutations, rollback/concurrency tests.
- [x] Organization/building scope, guard-device binding, dispute IDOR, socket room authorization, scoped admin/support/finance access.
- [x] BullMQ workers with deterministic jobs and cron fallback.
- [x] Web Push model/API/PWA worker/Profile opt-in; VAPID capability gating.
- [x] OIDC/Cognito admin login boundary (PKCE, JWKS, MFA/groups) with legacy demo fallback.
- [x] Payout provider interface, manual lifecycle, UTR, idempotency, refunds, balanced ledger settlement/reversal.
- [x] Dockerfile, Terraform scaffold, CI with production audit/migration dry-run/Docker/Playwright, k6 thresholds, runbooks.

## External execution / evidence pending

- [ ] Production Atlas paise migration: backup, dry-run, `--apply --confirm`, second dry-run, reports.
- [ ] Live Cognito/OIDC IdP validation (MFA, groups, cookie/session/logout).
- [ ] Live Redis/BullMQ multi-worker drill.
- [ ] Live YouPI HTTPS checkout/webhook staging validation with low-value UPI.
- [ ] Automated payout rail and provider KYC/settlement reconciliation.
- [ ] VAPID key deployment and real-device push delivery.
- [ ] Staging k6 target-load evidence.
- [ ] Sentry/OTLP collector, dashboards, alert routing.
- [ ] Backup restore and DR drill evidence.
- [ ] AWS Terraform validate/plan/apply and Render/Vercel production deploy.
- [ ] Real SMS/DLT, Cloudinary, YouPI merchant, and monitoring credentials.
- [ ] Dev-only glob/minimatch transitive advisories: track upstream Workbox/plugin fix (production audit is 0).

## Required secrets/config

`MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `REDIS_URL`, `QUEUE_MODE`, `YOUPI_*`, `PAYOUT_PROVIDER`, `WEB_PUSH_*`, `ADMIN_AUTH_MODE`, `OIDC_ISSUER/AUDIENCE/JWKS_URI/CLIENT_ID/SECRET`, `ADMIN_SESSION_SECRET`, `CLOUDINARY_*`, `MSG91_*`/`TWILIO_*`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, AWS role/account for Terraform/ECS, Vercel project tokens.

## Verdict

**Staging-ready and locally fully usable.** Real-money production remains blocked only by external execution and evidence: Atlas migration, live YouPI, Cognito validation, payout provider, Redis worker drill, VAPID delivery, staging load, monitoring alerts, backup/DR, cloud deployment, SMS, and Cloudinary. Do not represent YouPI as a certified payment provider.
