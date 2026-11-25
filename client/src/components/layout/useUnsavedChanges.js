import { useCallback, useEffect, useState } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import { flushSync } from 'react-dom';

// Data-router blocking covers links, programmatic navigation and browser Back.
// A separate local transition handles term/view/student changes on the same page.
export function useUnsavedChanges(dirty, onDiscard, allowNavigation) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !allowNavigation?.({ currentLocation, nextLocation }));
  const [pending, setPending] = useState(null);
  useBeforeUnload(useCallback(event => {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  }, [dirty]));
  useEffect(() => {
    if (!dirty) return;
    const leave = event => { event.preventDefault(); setPending(() => event.detail); };
    window.addEventListener('workspace:leave',leave);
    return () => window.removeEventListener('workspace:leave',leave);
  },[dirty]);
  function request(action) {
    if (dirty) setPending(() => action);
    else action();
  }
  function stay() {
    setPending(null);
    if (blocker.state === 'blocked') blocker.reset();
  }
  function discard() {
    const action = pending;
    flushSync(() => { onDiscard(); setPending(null); });
    if (blocker.state === 'blocked') blocker.proceed();
    else action?.();
  }
  return { request, stay, discard, open: !!pending || blocker.state === 'blocked' };
}
