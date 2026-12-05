# SpotEarn bug tracking report

## Fixed (verified)

| ID | Severity | Area | Description / root cause | Fix | Verification |
|---|---|---|---|---|---|
| BUG-001 | High | Admin | Block endpoint referenced undefined `publicUser` | Imported helper | API test passes |
| BUG-002 | Medium | UI | Hero/search detail overflowed at 320px | min-width/grid/overflow fixes | Responsive audit 0 |
| BUG-003 | Medium | UI | Native selects inconsistent/clipped | Accessible Radix dropdown | Dropdown + axe pass |
| BUG-004 | High | Booking | Past start times accepted | Client/server future-time validation | Build + flow tests |
| BUG-005 | High | YouPI | Duplicate UTR could surface as 500 | Pre-check UTR; 409 + idempotent handling | YouPI test passes |
| BUG-006 | High | YouPI | Concurrent duplicate webhook could race | Delivery lease + transaction/conditional claims | Concurrency test passes |
| BUG-007 | Medium | API | 500 messages/stack risk, no request ID | Sanitized 500s + `X-Request-Id` | Build/tests |
| BUG-008 | Medium | Security | Payment/admin endpoints lacked limits | Payment/webhook + global API limits | Tests/QA |
| BUG-009 | Medium | QA | Scripts used removed mock-UPI method | Updated to wallet | Full QA passes |
| BUG-010 | High | Payment | Legacy mock wallet top-up could credit in production | Production 403 gate | Code review/build |
| BUG-011 | Low | UI | Dead low-wallet modal in booking detail | Removed | Build |
| BUG-012 | Medium | UI | Janky scrolling, sticky-header drift, anchors, drift, offscreen animations | `overflow-x: clip`, solid headers, explicit anchors, in-view gating, paused animations | Scroll audit 320–1440 passes |
| BUG-013 | Critical | Money | Rupee floats canonical across money fields | Canonical paise, exact helpers, compatibility mirrors, seed/hooks, idempotent migration | 65 tests + migration evidence |
| BUG-014 | High | Ledger | Partial wallet/payment/ledger sequences | Transactions, conditional claims, shared job services, exact ledger, fault hooks | Rollback/concurrency tests pass |
| BUG-015 | High | RBAC | Cross-building access and dispute IDOR | Scope middleware, booking scope, guard binding, socket auth, scoped tests | 8 authz tests pass |
| BUG-016 | High | Queues | Cron-only multi-instance operation | BullMQ workers, deterministic repeat jobs, cron fallback | Queue mode/unit tests pass; Redis integration pending |
| BUG-017 | Medium | Push | No web-push path | Subscription model/API, VAPID gating, custom PWA SW, Profile opt-in | Capability-off tests + PWA build pass; live delivery pending |
| BUG-018 | High | Admin auth | No OIDC/SSO boundary | PKCE login/callback, JWKS verification, MFA/group checks, cookie auth, OIDC UI | Fail-closed tests pass; live IdP validation pending |
| BUG-019 | High | Payouts | No provider/state/refund workflow | Manual provider, lifecycle, UTR, idempotency, refunds, balanced ledger, admin UI | Payout lifecycle/rollback tests pass |
| BUG-020 | Medium | Observability | No structured logs/metrics/error capture | JSON logs, request metrics, health flags, optional Sentry | Infrastructure tests pass; external alerting pending |
| BUG-021 | Medium | Browser/deps | Chrome-only QA, no perf evidence, vulnerable Vite | Playwright 4-browser suite, Lighthouse, Vite 8/PWA 2 | 8 Playwright tests pass; Lighthouse 86/100/100/92 |

## External verification pending (code complete, do not claim live)

| ID | Severity | Area | Issue | Required action |
|---|---|---|---|---|
| OPN-003 | High | Admin | OIDC code is implemented but a real Cognito/OIDC IdP was not available | Configure IdP, verify MFA/group/cookie/logout in staging |
| OPN-004 | High | Queues | Local BullMQ mode/repeat jobs verified; multi-process shared-DB worker drill remains | Run Redis + two workers against staging and duplicate-job drill |
| OPN-005 | High | YouPI | No live self-hosted gateway staging test | Deploy HTTPS YouPI, run low-value UPI E2E |
| OPN-006 | High | Payouts | Manual provider only; no automated bank/PSP rail | Complete provider KYC/API/webhook/reconciliation |
| OPN-008 | Medium | Push | Local VAPID capability is enabled; real-device delivery remains | Install PWA over HTTPS and verify pushes |
| OPN-010 | Medium | Performance | Local k6 smoke p95 86.14 ms; full staging load evidence absent | Run full k6 profile against staging under approved load |
| OPN-011 | Medium | Observability | Sentry/OTLP configured only optionally | Connect DSN/collector, dashboards, alert routing |
| OPN-012 | Low | Dev deps | Dev-only glob/minimatch transitive advisories remain | Track Workbox/plugin upstream fix; production audit 0 |
| OPN-013 | High | Deployment | Money migration not executed on production Atlas | Backup, dry-run, `--apply --confirm`, verify, retain report |
| OPN-014 | High | Operations | Cloud deploy, backup/DR, SMS/Cloudinary evidence absent | Execute runbooks in `docs/runbooks/OPERATIONS.md` |

## Additional verified fixes (2026-12-03)

- Optional email/password auth with scrypt hashing, hashed single-use verify/reset tokens, lockout, SMTP/capture transport, and tests.
- Refresh tokens moved to HttpOnly/SameSite cookies; logout/reuse revocation tested.
- Participant-only printable booking receipts.
- Guard exit QR/OTP evidence without settlement.
- Admin financial reconciliation for pending/observed payments, duplicate escrow/UTR, ledger and booking mismatches, and negative wallets.
- Authenticated favorites with approved-spot-only enforcement.
- Saved-search alerts with idempotent matching, push/in-app notifications, search-page save action, and profile management.
- Admin payout reconciliation panel and profile favorites/saved-search management.
- Recursive Mongo operator/dotted-key sanitization and explainable admin risk signals.
- Vitest/React Testing Library component-test foundation with a favorite-button test.

## Reproduction evidence

- `npm test`: **67 pass, 0 fail**.
- `npm run test:client`: **1 pass** (React component test).
- `npm run test:qa`: **FULL QA: PASS** (flows, hero, scroll, realtime, failure, monthly, host/admin, axe, responsive, release config).
- `npx playwright test`: **8/8 pass** (Chromium, Firefox, WebKit, mobile Chrome).
- Production Lighthouse: Performance 86, Accessibility 100, Best Practices 100, SEO 92.
- `npm run build`: Vite 8 + PWA 2 production build passes.
- `npm audit --omit=dev`: **0 vulnerabilities**.
- Full `npm audit`: 4 moderate dev-only glob/minimatch transitive advisories.
- Money migration dry-run and legacy/apply/verify tests pass.
- Local BullMQ/Redis mode verified with repeat jobs and realtime Redis adapter.
- Local k6 smoke: 290 requests, 0 failed, nearby p95 86.14 ms.
- Local VAPID capability enabled (`pushEnabled:true`).

## Status

The app is **staging-ready** and locally fully usable. Real-money production remains blocked only by external execution and evidence: Atlas migration, live YouPI, Cognito validation, SMTP delivery, payout rail, Redis worker drill, VAPID delivery, staging load, observability alerts, backup/DR, cloud deployment, SMS, and Cloudinary.
