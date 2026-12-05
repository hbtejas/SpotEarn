# SpotEarn QA Audit

Date: 2026-12-01
Commit baseline: `release/staging-hardening` from `main` at `7006d8d`.

## Architecture

- **Frontend:** React 18, Vite 8, TypeScript, Tailwind 3, React Router 7, TanStack Query, Zustand, Framer Motion, Leaflet/OSM, Radix Select, PWA 2.
- **Backend:** Node.js 22+, Express 4 (CommonJS), Socket.io, Mongoose 8, JWT + rotating refresh sessions, Zod.
- **Database:** MongoDB; Atlas in production, in-memory replica set locally.
- **Payments:** YouPI-PG (backend-created sessions, signed webhooks, exact-once reconciliation). Wallet retained. Razorpay removed.
- **Jobs:** BullMQ repeat workers when Redis is configured, with safe cron fallback locally.
- **Deployment:** Dockerfile, Render blueprint, Vercel SPA config, AWS Terraform scaffold, GitHub Actions CI/manual ECS deploy, k6 script.

## Existing features

Public landing/hero/search, OTP + mock Google auth, driver search/map/filters/sort, spot detail, holds, wallet payments, YouPI UPI checkout, booking pass QR/OTP, guard verification, check-in/out, overstay/no-show, early return, extend/cancel/refund, chat, reviews, host listing/toggle/schedule/bulk, earnings/payouts/wallet, payment history, admin stats/approvals/users/live bookings/disputes/audit, PWA.

## Critical dependencies

React, Express, Mongoose, Socket.io, Zod, JWT, YouPI API/checkout, Atlas, Redis (optional), Cloudinary (optional), MSG91/Twilio (optional), Leaflet tiles, AWS/Terraform (deployment only).

## Verified strengths

- 67 backend tests and 1 React component test pass, including exact paise boundaries, idempotent money migration, concurrent confirmation, extension settlement, payout lifecycle/rollback, authorization/RBAC, admin OIDC fail-closed, infrastructure, email/password auth, HttpOnly cookie refresh, receipts, exit verification, reconciliation, favorites, saved-search alerts, YouPI observed/reconciled, migration, and socket.
- Playwright Chromium/Firefox/WebKit/mobile Chrome: 8/8 pass.
- Lighthouse production preview: Performance 86, Accessibility 100, Best Practices 100, SEO 92.
- Production dependency audit: 0 vulnerabilities.
- Full browser QA passes: booking/conflict/realtime/monthly/host-admin flows, hero, scroll, dropdown, UI journeys, axe 0 violations, responsive document overflow 0 at 320/360/390/768/1440.
- Scroll audit passes at 320/360/390/768/1440 in dev and production preview: headers stay sticky, anchors clear the header, horizontal drift and long tasks are 0, and offscreen/touch animations pause.
- Financial writes use canonical integer paise and Mongo transactions; confirmation, checkout, cancellation, extension, no-show, overstay, payout, dispute refund, top-up, and YouPI fulfillment are covered by exactness/rollback/concurrency tests.
- Organization/building scope, guard devices, socket rooms, dispute IDOR, admin OIDC, payout lifecycle, web push, BullMQ, structured logs, and health mode flags are implemented.
- Production build succeeds on Vite 8; custom PWA service worker and push handler generated.
- Request IDs, sanitized 500 responses, global/payment rate limits, and YouPI duplicate protections are present.

## Findings (open)

| Area | Finding | Severity |
|---|---|---|
| Deployment | Integer-paise migration is tested and idempotent, but has not been run against production Atlas. | High (release operation) |
| Admin | OIDC/Cognito login boundary is implemented; live IdP/MFA/group/session verification is pending. | High (external) |
| Queues | BullMQ workers are implemented; live Redis multi-worker drill is pending. | High (external) |
| YouPI | Only mock/sandbox tests; no real self-hosted checkout/webhook validation; checkout UI disabled locally. | High (external config) |
| Payouts | Manual provider and lifecycle are implemented; no automated bank/PSP rail or KYC. | High (external) |
| Push | Web push code and opt-in are implemented; VAPID deployment and real-device delivery are pending. | Medium (external) |
| Performance | Local Lighthouse is 88 performance; k6 target-load/p95 staging evidence is still absent. | Medium (external) |
| Observability | Structured logs, health metrics, and optional Sentry exist; dashboards/alert routing/DSN are pending. | Medium (external) |
| Uploads | Cloudinary signing exists; production CSP/iframe verification and base64 fallback policy need final review. | Medium |
| Dev deps | Dev-only glob/minimatch transitive advisories remain; production audit is 0. | Low |
| Operations | Cloud deploy, backup/DR drill, real SMS/DLT, and Cloudinary evidence are pending. | High (external) |

## Security review

Implemented: OTP hashing/attempt limits, blocked accounts, refresh rotation/reuse detection, RBAC, participant checks, Zod validation, raw-body HMAC webhook verification, timestamp tolerance, webhook/UTR idempotency, payment rate limits, helmet, CORS allowlist, sanitized 500s, request IDs, no client-trusted payment success.

Gaps: CSP for YouPI iframe/Cloudinary, browser security testing, deployment secrets/rotation verification, live provider testing, monitoring, backup/restore evidence, and real IdP/Redis/push drills.

## Performance observations

Current production chunks (Vite 8/Rolldown): main/app ~102 kB, UI shared ~171 kB, React vendor ~112 kB, map ~292 kB, motion ~115 kB, Earnings/Recharts ~366 kB, QR scanner ~368 kB; PWA precache ~1.97 MB. Local Lighthouse production preview: Performance 86, Accessibility 100, Best Practices 100, SEO 92. Local k6 smoke: 290 requests, 0 failed, nearby p95 86.14 ms. Hero scroll timing is ~16.67 ms average, ~16.8 ms p95, 0 frames over 50 ms, 0 long tasks at all five audited widths. Full staging k6 p95 evidence is still pending.

## Technical debt

Dual rupee/paise compatibility fields, `Payment.status` vs `lifecycleStatus`, optional Redis fallbacks, admin still bundled in the consumer SPA (OIDC enforced), multi-script QA runners, test-only mock branches, and dev-only glob/minimatch advisories.

## Production risks

Staging-ready, not real-money production-ready until the Atlas paise migration, live YouPI staging, real OIDC IdP, Redis/BullMQ drill, payout provider, VAPID delivery, backup/restore, staging k6, monitoring alerts, cloud deployment, SMS/Cloudinary, and provider/regulatory review are complete. YouPI itself is experimental and observer-based.
