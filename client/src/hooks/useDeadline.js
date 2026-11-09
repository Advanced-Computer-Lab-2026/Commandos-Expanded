import { useEffect, useState } from 'react';

// Advance the server-provided time while the page is open; the API still enforces writes.
export function useDeadline(deadline, availability) {
  const serverNow = availability?.serverNow;
  const [now, setNow] = useState(() => new Date(serverNow || Date.now()).getTime());
  useEffect(() => {
    const receivedAt = Date.now();
    const serverTime = new Date(serverNow || receivedAt).getTime();
    const timer = setInterval(() => setNow(serverTime + Date.now() - receivedAt), 250);
    return () => clearInterval(timer);
  }, [serverNow]);
  const cutoff = new Date(deadline).getTime();
  return availability?.allowed === false || !deadline || !Number.isFinite(cutoff) || now >= cutoff;
}
