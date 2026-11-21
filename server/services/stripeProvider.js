import crypto from 'node:crypto';
import { ApiError } from '../utils/ApiError.js';

function clientOrigin() {
  let url;
  try { url = new URL(process.env.CLIENT_URL); } catch { throw new ApiError(503, 'Configure CLIENT_URL before enabling Stripe test checkout.'); }
  const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (!(url.protocol === 'https:' || localHttp) || url.username || url.password) {
    throw new ApiError(503, 'CLIENT_URL must be HTTPS, or localhost for development.');
  }
  return url.origin;
}

export function stripeConfiguration() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!(secretKey?.startsWith('sk_test_') || secretKey?.startsWith('rkcs_test_'))) {
    throw new ApiError(503, 'Configure a Stripe test-mode secret key (sk_test_ or rkcs_test_).');
  }
  if (!webhookSecret?.startsWith('whsec_')) throw new ApiError(503, 'Configure Stripe’s test webhook signing secret.');
  return { secretKey, webhookSecret, clientOrigin: clientOrigin() };
}

export function stripeConfigured() {
  try { stripeConfiguration(); return true; } catch { return false; }
}

async function stripeRequest(config, path, { method = 'POST', body, idempotencyKey } = {}) {
  let response;
  try {
    response = await fetch(`https://api.stripe.com/v1/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ApiError(502, 'Stripe test checkout could not be reached. Retry the payment.');
  }
  const responseText = await response.text();
  let result;
  try { result = JSON.parse(responseText); } catch { result = null; }
  if (!response.ok || !result) {
    const stripeDetails = [result?.error?.type, result?.error?.code, result?.error?.param]
      .filter(value => typeof value === 'string').map(value => value.replace(/[^a-zA-Z0-9_.\[\]-]/g, '').slice(0, 80));
    const stripeMessage = typeof result?.error?.message === 'string' ? result.error.message.replace(/[\r\n]+/g, ' ').slice(0, 180) : '';
    throw new ApiError(502, stripeDetails.length
      ? `Stripe rejected the test checkout request (${stripeDetails.join(', ')}). ${stripeMessage}`
      : `Stripe returned HTTP ${response.status} (${response.headers.get('content-type')?.split(';')[0] || 'unknown response type'}). Check the test-mode configuration.`);
  }
  return result;
}

export const stripeProvider = {
  async createCheckout(config, { attemptId, requestId, studentId, email, amountCents, productName }) {
    const query = new URLSearchParams({ stripe: 'success', stripe_attempt: attemptId });
    const cancelQuery = new URLSearchParams({ stripe: 'cancelled', stripe_attempt: attemptId });
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('success_url', `${config.clientOrigin}/student/extra-hours-payment?${query.toString()}&session_id={CHECKOUT_SESSION_ID}`);
    form.set('cancel_url', `${config.clientOrigin}/student/extra-hours-payment?${cancelQuery.toString()}`);
    form.set('client_reference_id', requestId);
    form.set('customer_email', email);
    form.set('allowed_payment_method_types[0]', 'card');
    form.set('line_items[0][price_data][currency]', 'egp');
    form.set('line_items[0][price_data][unit_amount]', String(amountCents));
    form.set('line_items[0][price_data][product_data][name]', productName);
    form.set('line_items[0][quantity]', '1');
    for (const [key, value] of Object.entries({ attemptId, requestId, studentId })) {
      form.set(`metadata[${key}]`, value);
      form.set(`payment_intent_data[metadata][${key}]`, value);
    }
    const session = await stripeRequest(config, 'checkout/sessions', {
      body: form,
      idempotencyKey: `extra-hours-${attemptId}`,
    });
    if (typeof session.id !== 'string' || typeof session.url !== 'string' || !session.url.startsWith('https://checkout.stripe.com/')) {
      throw new ApiError(502, 'Stripe did not return a valid hosted checkout.');
    }
    return { id: session.id, checkoutUrl: session.url };
  },

  retrieveCheckout(config, sessionId) {
    const query = new URLSearchParams({ 'expand[]': 'payment_intent' });
    return stripeRequest(config, `checkout/sessions/${encodeURIComponent(sessionId)}?${query.toString()}`, { method: 'GET' });
  },

  expireCheckout(config, sessionId) {
    return stripeRequest(config, `checkout/sessions/${encodeURIComponent(sessionId)}/expire`);
  },
};

export function verifyStripeWebhook(rawBody, signatureHeader, webhookSecret) {
  if (!Buffer.isBuffer(rawBody) || typeof signatureHeader !== 'string') throw new ApiError(400, 'Invalid Stripe webhook request.');
  const pieces = signatureHeader.split(',').map(part => part.split('=', 2));
  const timestamp = pieces.find(([key]) => key === 't')?.[1];
  const signatures = pieces.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!/^\d+$/.test(timestamp || '') || !signatures.length || signatures.some(value => !/^[a-f0-9]{64}$/i.test(value))) {
    throw new ApiError(400, 'Invalid Stripe webhook signature.');
  }
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) throw new ApiError(401, 'Expired Stripe webhook signature.');
  const expected = crypto.createHmac('sha256', webhookSecret).update(`${timestamp}.`).update(rawBody).digest();
  const valid = signatures.some(value => {
    const actual = Buffer.from(value, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  });
  if (!valid) throw new ApiError(401, 'Invalid Stripe webhook signature.');
  try { return JSON.parse(rawBody.toString('utf8')); } catch { throw new ApiError(400, 'Invalid Stripe webhook event.'); }
}
