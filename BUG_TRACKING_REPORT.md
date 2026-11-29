# SpotEarn bug tracking report

## Fixed (verified)

| ID | Severity | Area | Description / root cause | Fix | Verification |
|---|---|---|---|---|---|
| BUG-001 | High | Admin | Block endpoint referenced undefined `publicUser` | Imported helper | API test passes |
| BUG-002 | Medium | UI | Hero/search detail overflowed at 320px | min-width/grid/overflow fixes | Responsive audit 0 |
| BUG-003 | Medium | UI | Native selects inconsistent/clipped | Accessible Radix dropdown | Dropdown + axe pass |
| BUG-004 | High | Booking | Past start times accepted | Client/server future-time validation | Build + flow tests |
| BUG-005 | High | YouPI | Duplicate UTR could surface as 500 | Pre-check UTR; 409 + idempotent handling | New test passes |
| BUG-006 | High | YouPI | Concurrent duplicate webhook could race | Delivery lease + transaction/conditional claims | New concurrency test passes |
| BUG-007 | Medium | API | 500 messages/stack risk, no request ID | Sanitized 500s + `X-Request-Id` | Build/tests |
| BUG-008 | Medium | Security | Payment/admin endpoints lacked limits | Payment/webhook + global API limits | Tests/QA |
| BUG-009 | Medium | QA | Scripts used removed mock-UPI method | Updated to wallet | Full QA passes |
| BUG-010 | High | Payment | Legacy mock wallet top-up could credit in production | Production 403 gate | Code review/build |
| BUG-011 | Low | UI | Dead low-wallet modal in booking detail | Removed | Build |

## Open (not fixed; do not claim release-ready)

| ID | Severity | Area | Issue | Impact | Required action |
|---|---|---|---|---|---|
| OPN-001 | Critical | Money | Rupee floats still used for core business storage | Rounding risk; violates integer-money requirement | Expand–contract to integer paise, dual-write, backfill, verify |
| OPN-002 | High | Ledger | Some wallet/escrow/ledger sequences not fully transactional | Partial financial inconsistency on failure | Transaction + idempotency refactor |
| OPN-003 | High | Admin | No separate Cognito/SSO admin app | Admin in consumer bundle; weaker isolation | Separate admin app + OIDC/MFA |
| OPN-004 | High | Queues | Cron worker only; BullMQ installed but unused | Duplicate jobs across instances | BullMQ + outbox/leases |
| OPN-005 | High | YouPI | No live self-hosted gateway staging test | Real checkout/webhook unverified | Deploy YouPI HTTPS, run sandbox E2E |
| OPN-006 | High | Payouts | No automated payout rail | Manual wallet payouts | Provider/payout integration |
| OPN-007 | Medium | RBAC | Building/org membership not enforced everywhere | Cross-building scope risk | Middleware + IDOR tests |
| OPN-008 | Medium | Notifications | No FCM/web push | Offline UX limited | FCM/VAPID adapter |
| OPN-009 | Medium | Browser | Chrome-only automation | Firefox/Safari regressions unknown | Playwright cross-browser |
| OPN-010 | Medium | Performance | No Lighthouse/k6/p95 evidence | Bottlenecks unknown | Staging measurements |
| OPN-011 | Medium | Observability | No Sentry/OTel/dashboards | Slow incident detection | Add instrumentation/alerts |
| OPN-012 | Low | Dev deps | Dev-only Vite/Workbox advisories | Build-time only | Plan Vite major upgrade |

## Reproduction evidence

- `npm test`: 24 pass, 0 fail.
- `npm run build`: server syntax check + client production build pass.
- `npm run test:qa`: all flow/hero/dropdown/UI/axe/responsive checks pass.
- `npm audit --omit=dev`: 0 vulnerabilities.
- 429 QA failures were caused by stale/overlapping test servers and were resolved by process cleanup + QA-only rate-limit override; not an application defect.

## Status

Release is **blocked** by OPN-001 and OPN-002; OPN-003/004/006/007 are required for the stated production scope or explicit risk acceptance.
