# SpotEarn production readiness checklist

Date: 2026-11-29

## Passed

- [x] Production build succeeds (`npm run build`).
- [x] 24 automated backend tests pass (`npm test`).
- [x] Full browser regression passes (`npm run test:qa`).
- [x] Axe WCAG: 0 violations on the audited route matrix.
- [x] Responsive: 0 document overflow at 320/360/390/768/1440.
- [x] Hero CTA above fold; no Hindi; favicon SVG/PNG/ICO.
- [x] Production dependency audit: 0 vulnerabilities.
- [x] Health endpoint; production config fail-fast; blank-seed check.
- [x] JWT refresh rotation/revocation; blocked-account checks.
- [x] YouPI HMAC raw-body verification, timestamp, replay/UTR idempotency; observed/reconciled separation.
- [x] Request IDs, sanitized 500s, API/payment rate limits.
- [x] Dockerfile, Render/Vercel configs, Terraform scaffold, CI/manual deploy, k6 script.
- [x] Deployment/env documentation and YouPI integration guide.

## Not complete / release blockers

- [ ] Integer-paise money storage and complete migration (currently rupee Number fields).
- [ ] Full atomic transaction coverage for every wallet/escrow/ledger mutation.
- [ ] Separate admin app with Cognito SSO + MFA.
- [ ] BullMQ/outbox worker replacement for cron with multi-instance safety.
- [ ] Real YouPI self-hosted HTTPS checkout/webhook staging validation.
- [ ] Automated host payout rail.
- [ ] Organization/building scope enforcement across every action.
- [ ] FCM/web push notifications.
- [ ] Firefox/Safari automated coverage.
- [ ] Lighthouse and k6 performance evidence at target load.
- [ ] Sentry/OpenTelemetry, dashboards, alerts.
- [ ] Backup restore and DR drill evidence.
- [ ] AWS Terraform validate/plan/apply and Render/Vercel production deploy.
- [ ] Real SMS, Cloudinary, YouPI merchant, and monitoring credentials.

## Required secrets/config

`MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `YOUPI_ENABLED`, `YOUPI_API_URL`, `YOUPI_CHECKOUT_URL`, `YOUPI_MERCHANT_ID`, `YOUPI_MERCHANT_KEY`, `YOUPI_WEBHOOK_SECRET`, `CLOUDINARY_*`, `MSG91_*`/`TWILIO_*`, `REDIS_URL`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, AWS role/account for Terraform/ECS, Vercel project tokens.

## Verdict

**Not production-ready yet.** The current feature set is demo/staging-ready with 24 tests and full browser QA, but the financial integer refactor, transactionality, real YouPI validation, admin SSO, queue safety, and deployment/prod-ops evidence are unresolved. Do not represent YouPI as a certified payment provider or the app as financially production-safe.
