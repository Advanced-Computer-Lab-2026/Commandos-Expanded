import { ApiError } from '../utils/ApiError.js';

export function paymobConfiguration() {
  const { PAYMOB_SECRET_KEY: secret, PAYMOB_PUBLIC_KEY: publicKey, PAYMOB_HMAC_SECRET: hmacSecret } = process.env;
  const integrationId = Number(process.env.PAYMOB_INTEGRATION_ID);
  let api, client;
  try { api = new URL(process.env.APP_URL || process.env.SERVER_PUBLIC_URL); client = new URL(process.env.CLIENT_URL); } catch { throw new ApiError(503, 'Configure Paymob sandbox credentials and public API/client URLs.'); }
  if (!secret?.includes('_test_') || !publicKey?.includes('_test_') || !hmacSecret || !Number.isSafeInteger(integrationId) || integrationId <= 0
    || api.protocol !== 'https:' || api.username || api.password || api.search || api.hash
    || !(client.protocol === 'https:' || client.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(client.hostname)) || client.username || client.password) {
    throw new ApiError(503, 'Configure valid Paymob test-mode credentials and an HTTPS public callback URL.');
  }
  return { secret, publicKey, hmacSecret, integrationId, apiBase: api.toString().replace(/\/$/, ''), clientOrigin: client.origin };
}
export function paymobConfigured() { try { paymobConfiguration(); return true; } catch { return false; } }

export const paymobProvider = {
  async createCheckout(config, payload) {
    let response;
    try { response = await fetch('https://accept.paymob.com/v1/intention/', { method: 'POST',
      headers: { Authorization: `Token ${config.secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(10000) }); }
    catch { throw new ApiError(502, 'Paymob could not be reached. Retry the payment later.'); }
    const result = await response.json().catch(() => null);
    if (!response.ok || typeof result?.client_secret !== 'string' || !/^\d+$/.test(String(result.intention_order_id))) {
      throw new ApiError(502, 'Paymob did not create a valid sandbox checkout. Check the integration configuration.');
    }
    return { orderId: String(result.intention_order_id), checkoutUrl: `https://accept.paymob.com/unifiedcheckout/?publicKey=${encodeURIComponent(config.publicKey)}&clientSecret=${encodeURIComponent(result.client_secret)}` };
  },
};
