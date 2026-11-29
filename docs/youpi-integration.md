# YouPI-PG integration

SpotEarn uses YouPI-PG for booking payments and wallet top-ups. Wallet remains available for existing balances, refunds, and host earnings. YouPI-PG is self-hosted and experimental; it is not represented as a certified payment provider.

## How it works

1. Driver holds a spot or selects a wallet top-up amount.
2. SpotEarn backend creates the YouPI payment session. Booking amounts come from the database, never the browser.
3. The browser opens the returned `checkoutUrl` in a full-height modal/iframe and polls SpotEarn for status.
4. YouPI sends signed webhooks. `OBSERVED_SUCCESS` only marks the payment observed.
5. Only `RECONCILED` + `settlementState=RECONCILED` + `method=UPI`, after gateway status verification, fulfills the booking or credits the wallet.
6. Duplicate deliveries/UTRs and duplicate wallet credits are rejected idempotently.

## YouPI setup

Run the YouPI payment API and checkout portal from the YouPI repository. Default local ports:

- Payment API: `http://localhost:6100`
- Checkout portal: `http://localhost:7000`
- Merchant admin: `http://localhost:6001`

In the YouPI merchant admin:

1. Create a merchant and copy the merchant ID/public key.
2. Configure the webhook URL: `https://<spotearn-api-host>/api/payments/youpi/webhook`.
3. Set and securely store the webhook signing secret.
4. Configure the bank observation channels and complete YouPI’s own setup.
5. For local testing, expose both SpotEarn and YouPI through an HTTPS tunnel (for example ngrok/Cloudflare Tunnel).

## SpotEarn environment

```text
YOUPI_ENABLED=true
YOUPI_MOCK=false
YOUPI_API_URL=https://pay-api.yourdomain.com
YOUPI_CHECKOUT_URL=https://pay.yourdomain.com
YOUPI_MERCHANT_ID=<merchant-id>
YOUPI_MERCHANT_KEY=<public-checkout-key>
YOUPI_WEBHOOK_SECRET=<webhook-signing-secret>
YOUPI_WEBHOOK_TOLERANCE_MS=7200000
YOUPI_TIMEOUT_MS=15000
YOUPI_TOPUP_MIN=10
YOUPI_TOPUP_MAX=100000
```

- `YOUPI_WEBHOOK_SECRET` is server-only. Never expose it in Vite or any frontend variable.
- `YOUPI_MERCHANT_ID`/`YOUPI_MERCHANT_KEY` are gateway public identifiers.
- For local development without a running gateway, leave `YOUPI_ENABLED=false`; Wallet checkout remains usable.
- `YOUPI_MOCK=true` is for automated tests only and is enabled automatically under `NODE_ENV=test`.

## Webhook security

SpotEarn verifies:

- HMAC-SHA256 over the raw request body (preferring `X-Gateway-Signature-V2` with `${timestamp}.${rawBody}`), using constant-time comparison.
- `X-Gateway-Timestamp` within `YOUPI_WEBHOOK_TOLERANCE_MS` (2 hours by default to cover YouPI retries).
- `X-Gateway-Delivery-Id` idempotency.
- Order ID, YouPI payment ID, amount in paise, currency, and UTR.
- `event=RECONCILED`, `settlementState=RECONCILED`, `method=UPI`.
- Gateway status/verification level before fulfillment.

A signed webhook alone does not prove bank settlement. Never credit from browser callbacks, redirects, iframe events, or `OBSERVED_SUCCESS`.

## Endpoints

- `POST /api/payments/youpi/orders` — create a booking or wallet-top-up session.
- `GET /api/payments/youpi/orders/:orderId` — poll local/gateway status.
- `POST /api/payments/youpi/orders/:orderId/cancel` — cancel an active session.
- `POST /api/payments/youpi/webhook` — public signed gateway webhook.
- `GET /api/payments/history` — authenticated payment history.
- `GET /api/payments/capabilities` — whether YouPI is enabled.

## Local testing

Start YouPI services, set `YOUPI_ENABLED=true`, and use an HTTPS tunnel for the webhook. Use YouPI’s sandbox/low-value test setup only.

Automated tests use the mock YouPI adapter:

```bash
npm test
```

They cover order creation, auth, observed vs reconciled, valid/invalid signatures, stale timestamps, duplicate deliveries/UTRs, amount mismatches, cancellation, and duplicate wallet credits. No real money is used.

## Deployment checklist

1. Start YouPI behind HTTPS; confirm payment API/checkout portal are reachable from the backend/browser.
2. Set backend env in Render/AWS; never commit secrets.
3. Set the webhook URL and verify reject/accept behavior with a test delivery.
4. Run MongoDB index creation through the normal app startup/migration.
5. Test create → checkout → OBSERVED → RECONCILED → booking/wallet update → history update.
6. Confirm `/api/health` and payment capabilities before exposing checkout.

## Troubleshooting

- **YouPI option hidden/disabled:** `YOUPI_ENABLED` is false or capability fetch failed.
- **Create order 503:** gateway URL/merchant ID missing or YouPI unreachable from the backend.
- **Webhook 401:** wrong secret, timestamp outside tolerance, or signature computed on parsed JSON instead of raw bytes.
- **Webhook 409:** amount/currency/payment ID/UTR mismatch or order mismatch.
- **Payment OBSERVED forever:** YouPI has observed the alert but has not reconciled a bank statement; check YouPI observers/reconciliation. Do not manually credit based on OBSERVED.
- **Paid after cancellation:** payment is recorded as `RECONCILED`/`due` with `refundRequired`; it is not fulfilled. Reconcile and refund manually.
- **Iframe blank:** checkout portal may block framing or be unreachable; use “Open in new tab”.

## Limitations

YouPI is an experimental self-hosted project. Its observer-based verification can be delayed, duplicated, spoofed, or misattributed; amount matching alone is not a payment identity. There is no bank API/settlement guarantee and no documented refund/payout API. Use low values, manual reconciliation, and qualified legal/bank/compliance review before accepting real customer payments. A valid webhook authenticates a message, not settlement.
