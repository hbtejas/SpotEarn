# SpotEarn final QA report

Date: 2026-12-01
Branch: `release/staging-hardening`

## Summary

SpotEarn is now **staging-ready**: all locally implementable release blockers are built and verified, the homepage has a targeted refresh, and the app passes backend, browser, cross-browser, accessibility, responsive, payment, authorization, and production-build checks.

It is still **not cleared for real-money production** because these require external credentials or infrastructure and were not executed: Atlas production money migration, live YouPI staging, Cognito/OIDC token validation against a real IdP, a real payout rail, AWS/Render/Vercel deployment, backup/DR drills, real SMS/Cloudinary delivery, and staged k6/Sentry/OTLP evidence.

## Test results

| Check | Result |
|---|---|
| Backend tests (`npm test`) | **67 passed, 0 failed** |
| Frontend component tests (`npm run test:client`) | 1 passed |
| Typecheck (`npm run typecheck`) | Pass |
| Production build (`npm run build`, Vite 8 + PWA 2) | Pass |
| Full browser QA (`npm run test:qa`) | **FULL QA: PASS** |
| Playwright Chromium/Firefox/WebKit/mobile Chrome | **8 passed** |
| Lighthouse production preview | Performance 86, Accessibility 100, Best Practices 100, SEO 92 |
| k6 local smoke | 290 requests, 0 failed, nearby p95 86.14 ms |
| Local BullMQ/Redis | Queue mode `bullmq`, repeat jobs completed |
| Local push capability | `pushEnabled:true`, VAPID capability endpoint enabled |
| Axe core + extra | 0 violations |
| Responsive 320–1440 | 0 document overflow |
| Hero audit | Pass at 390/1440; CTA above fold |
| Scroll audit | Pass at 320/360/390/768/1440; 0 long tasks, 0 horizontal drift |
| Production dependency audit | 0 vulnerabilities |
| Money migration dry-run and CLI | Pass |

## Implemented in this release

- Organization/building scope, guard-device binding, dispute IDOR protection, socket room authorization, scoped admin/support/finance access, and RBAC tests.
- BullMQ workers with deterministic repeat jobs and cron fallback; Redis not required for local tests.
- Web Push subscription model, capability-gated API, PWA service-worker push handling, Profile opt-in, and notification dispatch.
- Structured JSON logs, request metrics, enriched health flags, optional Sentry initialization, and request/error capture.
- OIDC/Cognito admin login boundary (PKCE, JWKS signature, issuer/audience/expiry/MFA/group checks), fail-closed production mode, OIDC-aware admin UI, and legacy demo fallback.
- Payout provider interface, manual adapter, payout lifecycle (requested/approved/paid/failed/rejected), UTR evidence, idempotency, duplicate-open guard, wallet refunds, and balanced ledger settlement/reversal.
- Production guards for mock OTP, mock payments, legacy admin auth, and standalone MongoDB transaction support.
- Optional email/password auth with scrypt hashing, verification/reset/change, lockout, hashed single-use tokens, SMTP/capture boundary, and HttpOnly refresh cookies.
- Participant-only booking receipts, favorites, scoped guard exit verification, and an admin financial reconciliation endpoint for pending/observed payments, duplicate escrow/UTR, ledger imbalance, booking totals, and negative wallets.
- Migration `--confirm` gate and report artifacts; migration/backup/YouPI/Cognito/queue/push/SMS/Cloudinary runbooks.
- Targeted landing-page refresh: truthful live proof, clearer driver/host paths, live-map featured spot, trust narrative, host CTA, and grouped footer. Hero/diorama/search/scroll behavior preserved.
- Vite 8 + PWA 2 upgrade, production dependency audit clean, Playwright cross-browser suite, Lighthouse report script, improved k6 thresholds, and CI checks for Docker, migration dry-run, audits, and cross-browser smoke.

## Remaining external release steps

1. Run the Atlas migration with backup, `--dry-run`, reviewed `--apply --confirm`, second dry-run, and stored reports.
2. Connect a real YouPI HTTPS merchant instance and run the low-value staging E2E.
3. Configure Cognito/OIDC and verify live MFA/group/session behavior.
4. Connect a payout provider and complete KYC/settlement reconciliation.
5. Deploy AWS/Render/Vercel infrastructure and obtain HTTPS/monitoring/backup evidence.
6. Configure the production SMTP provider for email verification/reset.
6. Run k6 against staging and connect Sentry/OTLP alerts.
7. Configure real SMS/DLT and Cloudinary.

**Verdict:** staging-ready and fully usable locally with demo data; real-money production remains gated by the external steps above.
