# SpotEarn architecture, security, and bug audit

Date: 2026-12-03
Branch: `release/staging-hardening`

## Executive summary

SpotEarn is a full-stack React/Express/MongoDB parking marketplace with wallet and escrow flows, host/guard/admin roles, YouPI payment integration (mock/observer model), real-time Socket.IO updates, BullMQ jobs, PWA/web push, OIDC admin boundary, and an in-memory local Mongo fallback. The existing financial and RBAC hardening remains intact. This pass added optional email/password authentication, HttpOnly refresh sessions, booking receipts, guard exit verification, financial reconciliation, and favorites.

The app is staging-ready. Real-money production is still blocked by external execution and evidence listed at the end; it must not be represented as production-ready yet.

## Technology inventory

- Client: React 18, Vite 8, TypeScript, Tailwind 3, React Router 7, TanStack Query, Zustand, Framer Motion, Leaflet/OSM, Socket.IO client, PWA 2/service worker.
- Server: Node/CommonJS, Express, Mongoose, Socket.IO, Zod, JWT, Helmet, rate limits, BullMQ/ioredis, Nodemailer, web-push, Sentry optional.
- Data: MongoDB replica set/sharded cluster for transactions; in-memory replica set for local development; Redis optional for locks/sockets/BullMQ.
- Auth: phone OTP (primary), optional email/password, JWT access token, rotated refresh sessions, HttpOnly refresh cookie, OIDC admin cookie/legacy demo.

## Route inventory

- Auth: OTP, Google mock, password register/login/forgot/reset/change, email verify/resend, refresh, logout, sessions, me.
- Spots: nearby/search/detail, create, bulk, my, patch, toggle, availability/schedule.
- Bookings: hold, confirm, my, detail, receipt, check-in, check-out, cancel, extend, host early return, messages, review.
- Payments: capabilities, YouPI create/status/cancel/webhook/history.
- Host: earnings, bookings, payouts, wallet top-up.
- Guard: booking lookup, entry verify, exit verify.
- Admin: stats, spots approval, users/block, bookings/live, disputes/refund, payouts/approve/paid/reject/fail, reconciliation, audit, system.
- Other: uploads/signing, geo, push subscriptions, favorites, health.

## Schema inventory

User, Otp, RefreshSession, AuthToken, Spot, City, Locality, Building, Booking, Message, Payment, Review, Payout, Dispute, Notification, SpotLock, IdempotencyKey, OutboxEvent, LedgerEntry, AuditEvent, Organization, Membership, GuardDevice, WebhookEvent, YoupiWebhookDelivery.

## Service and transaction inventory

- `booking.service.js`: hold/confirm/check-in/check-out/cancel/extend/no-show/overstay/early return/review, transactional money paths.
- `ledger.service.js`: balanced paise ledger, confirmation/release/refund/extension/payout/settlement/reversal/top-up/overstay.
- `money.js`: integer paise conversion, breakdown, refund split, overstay.
- `youpi.service.js`: order creation, signature verification, observed/reconciled fulfillment, duplicate handling.
- `payout.service.js`: provider boundary, manual adapter and lifecycle.
- `push.service.js`, `email.service.js`, `password.service.js`, `reconciliation.service.js`, `audit.service.js`, `transaction.js`.
- Jobs: hold expiry, no-show, reminders/overstay, pending payment expiry, schedules; BullMQ repeats with cron fallback.

## Confirmed fixes in this pass

| Area | Defect | Fix | Test |
|---|---|---|---|
| Auth | No email/password option | scrypt register/login/verify/reset/change, lockout, single-use hashed tokens | `auth-password.test.js` |
| Session | Refresh token persisted in localStorage | HttpOnly/SameSite refresh cookie; client stores access only | cookie refresh/logout test |
| Email | No transport boundary | capture local/test, SMTP production fail-closed | config/email tests |
| Finance | No receipts | participant-only printable receipt with fee/GST/refund | `receipt.test.js` |
| Finance | No reconciliation view | pending/observed, duplicate UTR/escrow, ledger, booking, negative wallet checks | `exit-reconciliation.test.js` |
| Guard | Entry only | scoped QR/OTP exit evidence without settlement | exit test |
| Customer | No favorites | authenticated add/list/remove, approved-only | `favorites.test.js` |

Earlier fixes remain: canonical paise, transactional mutations, org/building scope, IDOR/socket auth, BullMQ, push, observability, admin OIDC, payouts, homepage/accessibility/scroll.

## Security review

Implemented: scrypt password hashing, token hashing, single-use expiry, email normalization, generic login/forgot responses, lockout/backoff, refresh rotation/reuse detection, HttpOnly cookie, logout revocation, block checks, RBAC/scope, sanitized 500s, request IDs, rate limits, Zod validation, API idempotency, YouPI raw-body HMAC/replay/amount checks, production fail-closed flags.

Remaining review items:
- **Medium:** add an explicit Mongo-operator/dotted-key sanitizer or prove every query path validates; current mitigation is Zod + escaped regex but no global sanitizer.
- **Medium:** verify production CSP for YouPI iframe, Cloudinary images, OSM tiles, and websockets; current Helmet defaults need deployment validation.
- **Medium:** upload MIME/size/extension and Cloudinary fallback policy need a dedicated test matrix.
- **Medium:** no React component-test stack; critical flows are covered by Playwright/browser QA.
- **Low:** dev-only glob/minimatch advisories remain; production audit is 0.

## External blockers (not code-completable)

- **High:** Atlas replica-set migration/backup/PITR execution.
- **High:** live YouPI HTTPS merchant + low-value UPI staging validation.
- **High:** real Cognito/OIDC IdP and MFA verification.
- **High:** SMTP provider for verification/reset delivery.
- **High:** payout provider/KYC/bank rail.
- **Medium:** real-device HTTPS web-push delivery.
- **Medium:** Redis multi-worker staging drill.
- **Medium:** staging k6 load/p95, Sentry/OTLP alerts, backup/DR drill.
- **High:** AWS/Render/Vercel deployment, SMS/DLT, Cloudinary.

## Verification

- Backend: 67 tests pass plus 1 React component test (auth, cookies, receipts, exit, reconciliation, favorites, saved-search alerts, sanitizer, risk signals included).
- Typecheck and production build pass.
- Full browser QA, axe, responsive, hero, scroll, cross-browser, Lighthouse and money migration remain required before final release; run the commands in the continuation plan.
- Do not mark production-ready until the external blockers above are completed and evidenced.
