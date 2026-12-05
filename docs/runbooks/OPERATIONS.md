# SpotEarn operations runbooks

These runbooks cover the remaining external production steps. Local/staging code paths are implemented, but do not mark an item complete without evidence from the target environment.

## Atlas money migration

Prerequisites:
- Atlas project owner access.
- A replica set or sharded cluster; transactional writes fail on standalone MongoDB.
- A fresh Atlas snapshot or PITR recovery point.
- A maintenance window and release approval.

Steps:
1. Confirm `/api/health` reports `transactions:true` on the target database.
2. Stop writes or place the app in maintenance mode.
3. Run the preflight dry run:
   ```bash
   MIGRATION_REPORT_PATH=migration-reports/preflight.json \
     npm run migrate:money --workspace server -- --dry-run --report=migration-reports/preflight.json
   ```
4. Require zero mismatches, zero booking-integrity failures, zero ledger failures, and zero duplicate escrows.
5. Apply only with explicit confirmation:
   ```bash
   npm run migrate:money --workspace server -- --apply --confirm \
     --report=migration-reports/apply.json
   ```
6. Run the dry run again and require zero pending patches.
7. Restore traffic and monitor payment/ledger errors for at least one business cycle.
8. Store the reports with the release evidence.

Abort if any mismatch appears. Restore from the snapshot if the apply fails partway and the verification report is not clean.

## Backup and disaster recovery

RPO/RTO must be explicitly approved before launch. Until then:
- Enable Atlas continuous backup/PITR and a daily snapshot retention policy.
- Copy migration reports and release artifacts to versioned, encrypted storage.
- Restore the latest snapshot to a scratch Atlas project quarterly.
- Run `npm test`, `npm run test:qa`, and the migration verification against the restore.
- Record restore duration, data-loss window, operator, and failures.

## YouPI staging

Required:
- Public HTTPS YouPI API and checkout URLs.
- Merchant ID/key and webhook secret.
- A low-value test UPI instrument and access to settlement/observer state.
- Raw-body-preserving proxy for `/api/payments/youpi/webhook`.

Steps:
1. Set `YOUPI_ENABLED=true`, `YOUPI_MOCK=false`, and the real API/checkout/merchant/webhook values.
2. Verify `/api/payments/capabilities` reports `mode:"live"` and `webhookConfigured:true`.
3. Create a low-value booking order, complete UPI payment, and send the signed webhook with `scripts/youpi-webhook-send.mjs`.
4. Confirm `OBSERVED_SUCCESS` does not fulfill and `RECONCILED` fulfills exactly once.
5. Test duplicate delivery, duplicate UTR, amount mismatch, stale timestamp, and invalid signature.
6. Confirm refunds/disputes are not treated as settlement credits.
7. Keep `YOUPI_MOCK=true` only for explicit demos.

## Admin OIDC/Cognito

Required:
- User pool/domain/app client, callback/logout URLs, groups, and MFA policy.
- `ADMIN_AUTH_MODE=oidc`, `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URI`, `OIDC_CLIENT_ID`, and client secret if required.
- Group mapping to `admin`, `finance`, or `support`.
- `ADMIN_SESSION_SECRET` and HTTPS.

Steps:
1. Set the callback URL to `/api/admin/auth/callback` on the API origin.
2. Sign in through `/api/admin/auth/login`.
3. Verify MFA, expired/invalid token rejection, no-role rejection, and cookie/session logout.
4. Verify admin APIs prefer the OIDC cookie and reject legacy JWT admin access when OIDC is enforced.
5. Do not set `ALLOW_LEGACY_ADMIN_AUTH=true` outside an explicit demo.

## Payout operations

Manual provider is implemented. Automated payout rails require a provider account and KYC.
1. Host requests payout; wallet debits and ledger clearing entry are atomic.
2. Finance approves the request.
3. Finance sends the bank/UPI transfer and records UTR; ledger settlement is atomic.
4. Rejected/failed requests refund the wallet and reverse the clearing entry exactly once.
5. Reconcile provider settlement against paid payouts daily.

## BullMQ and Redis

Required:
- Redis 6.2+ (prefer 7) reachable from API and worker.
- `REDIS_URL`, `QUEUE_MODE=auto`, and a separate worker service running `npm run worker`.

Steps:
1. Verify `/api/health` reports `queueMode:"bullmq"`.
2. Confirm repeat jobs exist for holds, minute jobs, and schedules.
3. Stop one worker and verify another continues; duplicate financial jobs must remain idempotent.
4. Alert on queue depth, failed jobs, Redis errors, and worker restarts.

## Web push

1. Generate keys with `npx web-push generate-vapid-keys`.
2. Set `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, and `WEB_PUSH_SUBJECT`.
3. Serve the PWA over HTTPS and install it on a test device.
4. Enable notifications from Profile and verify booking/refund/payout pushes.
5. Verify expired subscriptions are removed.

## SMS and Cloudinary

- MSG91/Twilio production OTP requires provider credentials and, for India, DLT entity/template/sender approval.
- Cloudinary requires cloud name/API key/secret plus a reviewed upload preset and CSP allowance.
- Keep mock OTP disabled and `ALLOW_MOCK_OTP=false` in production except during an explicit demo.
