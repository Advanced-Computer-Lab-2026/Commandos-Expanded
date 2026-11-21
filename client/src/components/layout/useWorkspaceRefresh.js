import { useEffect, useRef } from 'react';

// Panels with independent resources can subscribe to programmatic workspace
// invalidation without exposing a manual refresh control.
export const WORKSPACE_REFRESH_EVENT = 'workspace:refresh';

export function useWorkspaceRefresh(reload) {
  const latest = useRef(reload);
  useEffect(() => { latest.current = reload; });
  useEffect(() => {
    const run = () => latest.current?.();
    window.addEventListener(WORKSPACE_REFRESH_EVENT, run);
    return () => window.removeEventListener(WORKSPACE_REFRESH_EVENT, run);
  }, []);
}
