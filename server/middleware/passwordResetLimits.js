// Bounded, process-local abuse limits. Multi-instance deployment needs a shared store.
export function createResetLimiter({ limit, windowMs = 15 * 60 * 1000, maxKeys = 10000, clock = Date.now } = {}) {
  const entries = new Map();
  return key => {
    const now = clock();
    let entry = entries.get(key);
    if (!entry || entry.expires <= now) {
      for (const [storedKey, stored] of entries) if (stored.expires <= now) entries.delete(storedKey);
      // Fail closed at capacity instead of evicting active limits.
      if (entries.size >= maxKeys && !entries.has(key)) return Math.ceil(windowMs / 1000);
      entry = { count: 0, expires: now + windowMs };
      entries.set(key, entry);
    }
    if (entry.count >= limit) return Math.max(1, Math.ceil((entry.expires - now) / 1000));
    entry.count += 1;
    return 0;
  };
}

export function resetIpLimit(consume) {
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const retryAfter = consume(req.ip);
    if (retryAfter) return res.set('Retry-After', String(retryAfter)).status(429).json({ message: 'Too many reset attempts. Please try again later.' });
    next();
  };
}
