# SpotEarn feature testing checklist

Legend: Working / Partial / Broken / Not implemented / External config / Manual verification.

## Public and auth

| Feature | Status | Evidence/notes |
|---|---|---|
| Landing hero, 3D diorama, CTA, calculator, map | Working | Browser/hero audits pass 320–1440; CTA above fold; sticky/anchor/offscreen scroll audit pass |
| Guest quick search → auth with params | Working | UI smoke passes |
| Phone OTP send/verify, demo accounts | Working | Mock provider tests; hashed OTP + attempts |
| Real SMS OTP | External config | MSG91/Twilio need credentials |
| Google login | Partial | Mock only |
| Session refresh/reuse/revoke | Working | Tests pass |
| Password reset/change | Not applicable | Passwordless OTP model |
| Profile/edit vehicle | Working | Validation tests |
| Payment history page | Working | Route/API implemented; not in standard axe matrix |

## Driver

| Feature | Status |
|---|---|
| Map/list, filters, sort, Near Me | Working |
| Spot detail/gallery/reviews/calendar | Working |
| Hold (5 min), conflict 409, expiry | Working |
| Wallet booking payment | Working |
| YouPI UPI create/checkout modal/poll/cancel | External config |
| Observed vs reconciled fulfillment | Working (mocked) |
| QR/OTP pass, check-in, checkout | Working |
| Extend, cancel/refund, early return | Working |
| Chat/review/dispute | Working |
| Realtime spot removal/status | Working |

## Guard / host

| Feature | Status |
|---|---|
| Public guard QR+OTP verification | Working |
| Guard offline queue | Manual verification |
| My spots + LISTED toggle | Working |
| Add spot/photos/schedule | Working |
| Bulk capacity/night mode | Working |
| Earnings/chart/timeline | Working |
| Request payout/wallet top-up | Manual provider lifecycle/refund/UTR working; automated rail pending |
| Building/organization scoping | Working; authz/IDOR/socket tests pass |

## Admin

| Feature | Status |
|---|---|
| Stats/revenue/live bookings | Working |
| Spot approvals | Working |
| Users search/block | Working; permission tests |
| Disputes/refund/resolve | Working |
| Audit log | API working; no dedicated UI |
| Separate SSO admin app | OIDC login/API boundary implemented; admin still in consumer SPA; live IdP pending |

## Cross-cutting

| Feature | Status |
|---|---|
| PWA install/service worker | Working build; install manual |
| Responsive 320–1440 | Working (document overflow 0) |
| Scroll/sticky/anchor behavior | Working at 320/360/390/768/1440; 0 long tasks; offscreen and touch animations paused |
| Integer paise / transactional financial writes | Working locally; exactness, rollback, concurrency, idempotent jobs, and migration tests pass |
| Axe WCAG | Working (0 violations on audited screens) |
| Firefox/Safari | Working via Playwright Chromium/Firefox/WebKit/mobile Chrome |
| Lighthouse/k6 | Lighthouse production run 86/100/100/92; k6 staging load pending |
| Web push notifications | Implemented with VAPID capability gating and Profile opt-in; live delivery pending |
| BullMQ workers | Implemented with deterministic repeats and cron fallback; live Redis drill pending |
| Redis distributed locks/socket adapter | Partial (optional; unverified with live Redis) |
| BullMQ/outbox | Not implemented |
| Backups/restore | Documented; not executed |
