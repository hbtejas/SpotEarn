# SpotEarn QA Audit

Date: 2026-11-29  
Commit baseline: `main` at `32c0192` plus working QA changes.

## Architecture

- **Frontend:** React 18, Vite 5, TypeScript, Tailwind 3, React Router 7, TanStack Query, Zustand, Framer Motion, Leaflet/OSM, Radix Select, PWA.
- **Backend:** Node.js 22+, Express 4 (CommonJS), Socket.io, Mongoose 8, JWT + rotating refresh sessions, Zod.
- **Database:** MongoDB; Atlas in production, in-memory replica set locally.
- **Payments:** YouPI-PG (backend-created sessions, signed webhooks, exact-once reconciliation). Wallet retained. Razorpay removed.
- **Jobs:** node-cron/interval worker (`src/worker.js`); BullMQ installed but not wired.
- **Deployment:** Dockerfile, Render blueprint, Vercel SPA config, AWS Terraform scaffold, GitHub Actions CI/manual ECS deploy, k6 script.

## Existing features

Public landing/hero/search, OTP + mock Google auth, driver search/map/filters/sort, spot detail, holds, wallet payments, YouPI UPI checkout, booking pass QR/OTP, guard verification, check-in/out, overstay/no-show, early return, extend/cancel/refund, chat, reviews, host listing/toggle/schedule/bulk, earnings/payouts/wallet, payment history, admin stats/approvals/users/live bookings/disputes/audit, PWA.

## Critical dependencies

React, Express, Mongoose, Socket.io, Zod, JWT, YouPI API/checkout, Atlas, Redis (optional), Cloudinary (optional), MSG91/Twilio (optional), Leaflet tiles, AWS/Terraform (deployment only).

## Verified strengths

- 24 backend tests pass, including YouPI observed/reconciled, bad signatures, amount mismatch, duplicate UTR, concurrent duplicate delivery, wallet credit exactly once, auth/RBAC, migration, socket.
- Production dependency audit: 0 vulnerabilities.
- Full browser QA passes: booking/conflict/realtime/monthly/host-admin flows, hero, dropdown, UI journeys, axe 0 violations, responsive document overflow 0 at 320/360/390/768/1440.
- Production build succeeds; PWA manifest/service worker generated.
- Request IDs, sanitized 500 responses, global/payment rate limits, YouPI duplicate protections added.

## Findings (open)

| Area | Finding | Severity |
|---|---|---|
| Money | Business fields are still stored/calculated as rupee `Number` floats; integer-paise storage migration is incomplete. | Critical |
| Ledger/wallet | Some wallet debit/refund/escrow/ledger sequences are not all in one Mongo transaction. | High |
| Admin | Separate Cognito/admin SSO app not implemented; admin remains in consumer app. | High (deferred) |
| Queues | Cron worker, not BullMQ/outbox; multi-instance duplicate-job risk. | High (deferred) |
| YouPI | Only mock/sandbox tests; no real self-hosted checkout/webhook validation; checkout UI disabled locally. | High (external config) |
| Payouts | No automated host payout rail; wallet/manual payouts only. | High (deferred) |
| Notifications | No FCM/web push; in-app/SMS adapters only. | Medium (deferred) |
| Scope/RBAC | Organization/building membership exists but is not fully enforced on every host/guard action. | Medium |
| Browser coverage | Automated tests use Chrome only; Firefox/WebKit not executed. | Medium |
| Performance | Bundle sizes recorded; no Lighthouse/k6 execution against staging, no p95 API measurement. | Medium |
| Logging | Request IDs added; no centralized structured logger/Sentry/OTel integration. | Medium |
| Uploads | Cloudinary signing exists; production CSP/iframe verification and base64 fallback policy need final review. | Medium |
| Dev deps | Dev-only Vite/Workbox advisories remain; production audit is 0. | Low |

## Security review

Implemented: OTP hashing/attempt limits, blocked accounts, refresh rotation/reuse detection, RBAC, participant checks, Zod validation, raw-body HMAC webhook verification, timestamp tolerance, webhook/UTR idempotency, payment rate limits, helmet, CORS allowlist, sanitized 500s, request IDs, no client-trusted payment success.

Gaps: integer money, full financial transactionality, membership scope enforcement, CSP for YouPI iframe/Cloudinary, browser security testing, deployment secrets/rotation verification, real provider testing.

## Performance observations

Current production chunks: main ~287.6 kB, React vendor ~221.4 kB, map ~154.4 kB, motion ~114.5 kB, Earnings/Recharts ~399.5 kB, QR scanner ~374.9 kB; PWA precache ~1.78 MB. Lazy routes already used; no measured Lighthouse or load-test evidence in this pass.

## Technical debt

Duplicate money/legacy rupee fields, `Payment.status` vs `lifecycleStatus` duality, cron worker vs installed BullMQ, optional Redis fallbacks, admin in consumer bundle, excessive multi-script QA runners, test-only mock branches.

## Production risks

Not release-ready until integer-paise migration, financial transactionality, real YouPI staging validation, admin SSO, backup/restore evidence, monitoring, cross-browser/performance evidence, and provider/regulatory review are complete. YouPI itself is experimental and observer-based.
