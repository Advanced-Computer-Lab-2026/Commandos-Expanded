# Stripe test payments: teammate setup and evaluation guide

This guide runs the extra-hours card payment flow against Stripe in **test mode**. Stripe's hosted Checkout page collects card details. The app does not receive or store card numbers or CVCs. Test transactions do not transfer real money.

The integration uses Stripe's REST API directly from the server, so **there is no `stripe` npm package to install**. Teammates need Node.js/npm for the project and Stripe CLI for local webhook forwarding.

## 1. Install the prerequisites

1. Install a current [Node.js LTS release](https://nodejs.org/) (npm is included).
2. Install the [Stripe CLI](https://docs.stripe.com/cli/install) for your operating system and open a new terminal. Check it is available with:

   ```powershell
   stripe --version
   ```

3. From the repository root, install the app dependencies once:

   ```powershell
   cd server
   npm install
   cd ..\client
   npm install
   cd ..
   ```

## 2. Create or select a Stripe test sandbox

The team needs a Stripe account to authenticate Stripe CLI and create/use a sandbox. In a terminal, run:

```powershell
stripe login
stripe sandbox create --email you@example.com
```

Replace the email with your own. Follow any browser prompts. A sandbox is an isolated Stripe test environment; it is not a real merchant account and its payments do not move money. If your team already has a sandbox, select that sandbox instead of creating another one. Stripe CLI sandbox credentials can expire, so check the CLI/Dashboard if an old key stops working.

Use that sandbox's **test secret key**. Do not use a live key. This server accepts `sk_test_...` and Stripe CLI restricted test keys starting `rkcs_test_...`.

## 3. Configure `server/.env`

Create `server/.env` if it does not exist. Keep the project's existing settings such as `PORT`, `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL`; add or update these Stripe lines:

```dotenv
STRIPE_SECRET_KEY=sk_test_REPLACE_WITH_YOUR_SANDBOX_SECRET_KEY
STRIPE_WEBHOOK_SECRET=whsec_REPLACE_AFTER_STARTING_STRIPE_LISTENER
CLIENT_URL=http://localhost:5173
```

Use the sandbox's actual test secret key in place of the example. Do not add quotes or spaces around `=`. Never commit `.env`, share its values, or use a key that starts with `sk_live_`.

## 4. Start the webhook listener and app

Open three terminals at the repository root. Keep all three running during a test.

**Terminal 1 — forward the required Stripe events to the local API:**

```powershell
stripe listen --events checkout.session.completed,checkout.session.expired,payment_intent.payment_failed --forward-to http://localhost:5000/api/financial/stripe/webhook
```

The CLI prints a webhook signing secret beginning with `whsec_`. Copy that value into `STRIPE_WEBHOOK_SECRET` in `server/.env`. The listener secret is separate from the Stripe API key and can change when you start a new listener. If it changes, update `.env` and restart the API. Leave this terminal open so Stripe can deliver webhook events.

**Terminal 2 — start the API:**

```powershell
cd server
npm run dev
```

**Terminal 3 — start the website:**

```powershell
cd client
npm run dev
```

Open the client URL printed by Vite (normally `http://localhost:5173`) and sign in as an advising student with an approved extra-hours request. If you changed `.env`, restart the API after saving it.

## 5. Run a card payment scenario

1. Open the student's approved extra-hours payment page and choose **Pay by card**. This creates a Stripe Checkout session and redirects to Stripe's hosted test checkout.
2. Enter one of the test card numbers below. For these cards, use any future expiry date (for example `12/34`), any three-digit CVC, and any value for other requested fields. American Express uses a four-digit CVC.
3. Complete Checkout and let it redirect back. For a 3D Secure card, complete the on-screen test authentication challenge.
4. Wait for the Stripe CLI terminal to show webhook delivery. The app only marks the charge paid after Stripe confirms success. The signed webhook updates the request, activates the approved courses, and creates the receipt. A return to the website by itself does not prove payment succeeded.
5. Refresh the extra-hours page if the status is delayed. The app also checks Stripe for a pending session when the page loads, to recover if a webhook was missed. If it remains pending, check the API terminal and Stripe CLI output; verify the listener is running and its current `whsec_` matches `server/.env`.

### Test cards for this flow

| Card number | Expected Stripe result | What to use it for |
| --- | --- | --- |
| `4242 4242 4242 4242` | Payment succeeds | Happy path: app should show Paid, issue a receipt, and activate the extra-hours courses. |
| `4000 0000 0000 0002` | Generic card decline | Declined payment outcome; it must not be marked Paid or activate courses. |
| `4000 0000 0000 9995` | Insufficient-funds decline | Tests the insufficient-balance/card decline message; it must not be marked Paid or activate courses. |
| `4000 0000 0000 3220` | 3D Secure authentication required, then succeeds when authenticated | Tests Stripe's authentication/challenge step followed by success. |
| `4000 0000 0000 1629` | 3D Secure authentication required, then declined | Tests failure after the authentication flow. |

These are Stripe's published test values, not real card numbers. Use them only with test-mode credentials and Stripe-hosted Checkout. More card brands and scenarios are listed in [Stripe's testing documentation](https://docs.stripe.com/testing).

### Cancellation and invalid input

- To test cancellation, start Checkout and use its Back/Cancel navigation to return without completing payment. The app should leave the request unpaid; it should not activate courses.
- To test field validation, enter malformed card data (for example a too-short number or an invalid expiry/CVC) and observe Checkout's inline validation. Stripe may reject invalid values before creating a payment attempt; this is different from a valid test card that reaches the issuer-decline simulation above.
- Don't use your own real card details, even on a page you believe is in test mode.

## 6. How to interpret the app's outcomes

- **Paid** means Stripe confirmed a successful test payment and the app processed the confirmation. It is still a simulated/test payment; no funds moved.
- **Declined or cancelled** means no successful payment was confirmed. The approved request and its courses should remain unapplied until a successful attempt.
- The Stripe test charge and the app's student wallet are separate. A successful Stripe test charge does not debit the wallet.
- A pending attempt can temporarily prevent starting another payment to avoid duplicate sessions. Complete/cancel the open Checkout session or wait for Stripe to expire it, then refresh. Do not edit MongoDB to force a payment state.
- Req 102 refunds an eligible completed charge into the **student wallet**; it does not reverse a Stripe test-card transaction.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Card option is missing | Check the API has all three variables set and was restarted: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `CLIENT_URL`. |
| Checkout cannot start | Check the server terminal and that the secret key belongs to the selected test sandbox and begins `sk_test_` or `rkcs_test_`. |
| Stripe succeeds but app stays pending | Keep `stripe listen` running; make sure it forwards the events in the command above and that its current `whsec_` matches `.env`. Check webhook/API output, then refresh the student's payment page to trigger status reconciliation. |
| Listener says it cannot reach the API | Start the server and confirm it is listening on port 5000; the forwarded endpoint is `/api/financial/stripe/webhook`. |
| Stripe reports an expired/invalid key | Re-select or renew the sandbox credentials, update `.env`, and restart the API. |

## Production note

This integration intentionally rejects live Stripe keys. Do not switch the test key to a live key for a class demonstration. Egypt's Stripe production account availability and requirements can change; consult [Stripe's availability page](https://stripe.com/global) before planning a real deployment. Test-mode EGP presentment does not by itself mean a live Stripe account can accept EGP in every country.
