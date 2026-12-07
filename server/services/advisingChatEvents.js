const listeners = new Map();

export function streamChatEvents(req, res) {
  const key = String(req.user._id);
  const clients = listeners.get(key) ?? new Set();
  if (clients.size >= 4) return res.sendStatus(429);

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write(': connected\n\n');
  clients.add(res);
  listeners.set(key, clients);

  const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 12000);
  const expiry = setTimeout(() => res.end(), 45000);
  res.once('close', () => {
    clearInterval(heartbeat);
    clearTimeout(expiry);
    clients.delete(res);
    if (!clients.size) listeners.delete(key);
  });
}

export function publishChatChange(...userIds) {
  for (const id of userIds) {
    for (const response of listeners.get(String(id)) ?? []) {
      if (!response.destroyed && !response.writableEnded && !response.writableNeedDrain) {
        response.write('data: changed\n\n');
      }
    }
  }
}
