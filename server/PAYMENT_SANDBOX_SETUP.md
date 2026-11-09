# Extra-hours sandbox checkout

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
