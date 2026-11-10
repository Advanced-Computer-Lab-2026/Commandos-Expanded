# Extra-hours sandbox checkout

## Hosted Paymob sandbox (91/93)

Set these server environment variables using Paymob **test-mode** credentials, then restart the API:

```dotenv
PAYMOB_SECRET_KEY=your-test-secret-key
PAYMOB_PUBLIC_KEY=your-test-public-key
PAYMOB_HMAC_SECRET=your-hmac-secret
PAYMOB_INTEGRATION_ID=your-card-integration-number
APP_URL=https://your-public-api-host
CLIENT_URL=http://localhost:5173
```

`APP_URL` is the API origin (without `/api`); it must be publicly reachable over HTTPS for callbacks. Test secret/public keys contain `_test_`. Never commit credentials. The UI shows **Pay with Paymob sandbox** only when configuration is valid. Choose Pay Now, enter a billing phone number and continue to Paymob. Use the test-card values provided by your Paymob account on the hosted page. Card numbers/CVC never enter this application's API or database.

The API creates an intention and stores its order ID before returning the checkout URL. Paymob POSTs to `/api/financial/paymob/callback?hmac=...`; this endpoint verifies the SHA-512 signature, stored signed order ID, integration, currency and amount before confirming payment. Pending, failed, authorization-only or forged callbacks cannot activate courses. Success atomically activates courses, writes a receipt and sends the owning student's notification. Repeated callbacks are idempotent. Browser redirects never confirm a payment. Refresh the student payment page after returning.

A pending provider attempt blocks wallet/defer/new checkout/reset to avoid duplicate settlement. If a callback is delayed, restore callback reachability and use Paymob's transaction delivery/retry tools; do not delete attempts or mark a request paid manually. A paid callback whose academic activation is no longer valid fails atomically and needs staff reconciliation against the provider transaction before retry. Provider-side reversal is outside this sandbox: requirement 102 refunds an eligible completed charge into the **student wallet**, not the test card.

Automated tests stub intention creation and sign transaction callbacks; browser tests cover entry to hosted checkout. A real Paymob test transaction and callback delivery remain unverified until credentials and a public API are configured. Google OAuth and real SMTP delivery are separate configuration checks.

References: [intention API](https://developers.paymob.com/paymob-docs/intention-apis/create-intention), [callback HMAC](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac).

## Local development simulator

The local sandbox is available while the React app runs in development mode. It needs no payment-provider credentials or callback URL. Choose a test card number in the checkout, enter a cardholder name, a future expiry date, and a three-digit CVC, then submit.

| Test card | Result |
| --- | --- |
| `4242 4242 4242 4242` | Approved |
| `4000 0000 0000 9995` | Declined: insufficient funds |
| `4000 0000 0000 0002` | Declined by issuer |

The card fields remain in the browser. The API accepts only a predefined outcome and rejects card fields. Successful sandbox payments create a receipt marked as simulated and activate the approved courses, so the schedule and receipt flow can be exercised. No real money moves. Failed and cancelled attempts do not activate anything and can be retried.

After a sandbox success, **Run another sandbox test** lets you exercise further outcomes on the same request. Each additional outcome creates its own attempt; each additional success creates another simulated receipt. The courses remain applied once, and the wallet is never debited.

The API disables sandbox outcomes when `NODE_ENV=production`. This local simulator models gateway responses; it does not contact or charge an external payment provider.

Checkout stays open while entering card fields or clicking outside the form. Only **Cancel and return** records a cancelled attempt. Repeated submission/cancellation clicks cannot start overlapping checkout requests. This behavior is shared by all student accounts; no account data reset is required.

Cancellation regression verification: reproduced the old backdrop-click cancellation, then verified the fix with two disposable student accounts using the development UI and an isolated replica set. Outside clicks and a 20-second pause preserved the entered name; approval, insufficient-funds decline, explicit cancellation and retry all produced the intended outcomes. All 26 available-notification/payment integration tests passed.
