import { useEffect, useRef } from 'react';

// Pressing a page's Refresh button announces this event. Panels that load their own data listen for it
// instead of carrying a Refresh button of their own, so one press reloads everything on the page.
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
