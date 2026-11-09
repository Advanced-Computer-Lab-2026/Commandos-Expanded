# Paymob test checkout setup

Req 91 calls for a gateway sandbox and says the platform must not store card numbers, CVVs, or gateway passwords. Paymob's hosted checkout is the realistic way to test that flow: the student leaves the app to enter payment details on Paymob, then the backend trusts only Paymob's signed callback.

## Configure test mode

1. Sign in to the Paymob Accept dashboard and switch its mode to **Test**.
2. In **Settings → API Keys**, copy the Test Secret Key, Public Key, and HMAC Secret. In **Payment Integrations**, copy the Test card integration ID.
3. Put these values in `server/.env`:

   ```dotenv
   PAYMOB_SECRET_KEY=<test secret key>
   PAYMOB_PUBLIC_KEY=<test public key>
   PAYMOB_INTEGRATION_ID=<test card integration id>
   PAYMOB_HMAC_SECRET=<test HMAC secret>
   APP_URL=https://<public-api-host>
   CLIENT_URL=http://localhost:5173
   ```

   `APP_URL` is the API origin, not the React app. Paymob must be able to reach `APP_URL/api/financial/paymob/callback`; localhost is not reachable from Paymob, so expose the local API using an HTTPS tunnel while testing. `CLIENT_URL` is where Paymob redirects the student's browser afterward.

4. Restart the server and use an approved QA payment request. Choose **Pay now → Continue to payment gateway**. Paymob hosts the card form; the app receives the signed result, records the attempt, and activates the course only after a verified successful callback.

Use Paymob's current test credentials and test payment data from its dashboard/docs. Do not substitute invented card numbers. Test credentials and integration IDs are mode-specific; live credentials are rejected by this app's test checkout. See [Paymob's credential guide](https://developers.paymob.com/paymob-docs/need-help/setup-guides/getting-integration-credentials) and [hosted checkout flow](https://developers.paymob.com/paymob-docs/integration-paths/apis).

The app never receives or saves the card number or CVV. A test transaction does not charge a real card. Configure production payments separately only after the system is approved for live payments.
