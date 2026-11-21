// Keep the query contract unchanged: trim search text and apply only the latest
// value. Shared by the toolbar, with injectable timers for deterministic tests.
export function createAutomaticSearch(onSearch, initialValue = '', { delay = 300, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const normalize = value => String(value ?? '').trim();
  let applied = normalize(initialValue);
  let pending = applied;
  let timer;
  const cancel = () => { if (timer !== undefined) clearTimer(timer); timer = undefined; };
  const flush = (value = pending) => {
    cancel();
    pending = normalize(value);
    if (pending === applied) return;
    applied = pending;
    onSearch(pending);
  };
  return {
    schedule(value) {
      cancel();
      pending = normalize(value);
      if (pending !== applied) timer = setTimer(() => flush(), pending ? delay : 0);
    },
    flush,
    cancel,
    reset(value = '') { cancel(); applied = pending = normalize(value); },
  };
}
