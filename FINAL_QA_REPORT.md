# SpotEarn final QA report

Date: 2026-11-29  
Commit baseline: `32c0192` + QA working tree.

## Summary

The current SpotEarn feature set passes its automated and browser regression suite. It is **not yet production-ready** because critical financial-storage/transactionality work and several deferred production capabilities remain. YouPI is integrated and mock-tested but not validated against a live self-hosted HTTPS gateway.

## Test results

| Check | Result |
|---|---|
| Backend tests (`npm test`) | **24 passed, 0 failed** |
| Production build (`npm run build`) | **Pass** |
| Full browser QA (`npm run test:qa`) | **Pass** |
| Flow tests (booking, conflict, realtime, monthly, host/admin) | Pass |
| Hero/logo/favicon | Pass |
| Dropdown interaction | Pass |
| UI journeys (guest→auth→search→spot→booking→pass) | Pass |
| Axe core (13 screens) | 0 violations |
| Axe extra (9 states) | 0 violations |
| Responsive 320/360/390/768/1440 | 0 document overflow |
| Production dependency audit | 0 vulnerabilities |
| Production fail-fast / blank-seed | Pass |

## Feature coverage

Core consumer, host, guard, admin, wallet, booking, QR/OTP, chat, reviews, disputes, earnings, payouts, YouPI create/webhook/reconcile/history, auth refresh/RBAC, uploads, city/building API, audit logs and migration are implemented. Deferred: Cognito admin SSO, BullMQ/outbox, FCM, automated payout rail, real provider/live payment validation.

## Bugs

- Fixed: 10 verified defects (admin import, mobile overflow, dropdowns, past time, YouPI duplicate UTR/concurrent webhook, error sanitization/request IDs, payment rate limits, QA scripts, prod mock top-up).
- Open: 12 tracked issues; 2 are release-blocking critical/high (money floats, incomplete financial transactionality). See `BUG_TRACKING_REPORT.md`.

## Security

Positive: OTP hashing/attempt limits, blocked accounts, refresh rotation, participant/RBAC checks, raw-body HMAC V2 verification, timestamp tolerance, replay/UTR idempotency, observed-vs-reconciled enforcement, sanitized 500s, request IDs, CORS/helmet, rate limits. Remaining: integer money, full transactionality, org/building scope, CSP review for iframe/Cloudinary, real provider testing, monitoring.

## Performance

Recorded build output: main ~287 kB, React ~221 kB, map ~154 kB, motion ~114 kB, Earnings/Recharts ~399 kB, QR scanner ~375 kB, PWA precache ~1.78 MB. No Lighthouse/k6/p95 evidence yet; no performance-improvement claim is made.

## Deployment status

Configs and guides exist (Dockerfile, Render, Vercel, Terraform scaffold, CI/manual ECS deploy, k6, health, env fail-fast). No cloud deployment or production migration was executed. Real YouPI/Atlas/Redis/Cloudinary/MSG91/FCM/AWS/Cognito credentials are required.

## Known limitations

- Integer-paise migration incomplete.
- Some wallet/escrow/ledger operations not fully transactional.
- Cron worker can duplicate across instances.
- Admin app is not isolated with SSO.
- No automated host payouts or push notifications.
- Browser tests are Chrome-only.
- YouPI is experimental, observer-based, has no documented refund/payout API, and must not be treated as certified settlement.

## Acceptance criteria

Passing: build, core tests, browser QA, axe, responsive, auth/RBAC regressions, YouPI mock lifecycle, dependency audit, deployment docs.

Not passing (release blockers): integer money, full financial transactions, real YouPI staging, admin SSO, BullMQ/outbox, payout rail, org scope, cross-browser/performance/monitoring/backup evidence.

## Recommended next steps

1. Complete integer-paise expand–contract migration.
2. Make every financial mutation transactional and add failure-injection tests.
3. Run YouPI against a real HTTPS self-hosted staging instance with low-value sandbox payments.
4. Split admin + Cognito SSO, then BullMQ/outbox, FCM, payout rail.
5. Add Playwright cross-browser, Lighthouse/k6, Sentry/OTel, backup/restore drills.
6. Re-run this QA suite and update reports before any public launch.

**Verdict:** stable demo/staging build; **not cleared for real-money production use**.
