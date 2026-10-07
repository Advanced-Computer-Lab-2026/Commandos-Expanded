import { useCallback, useEffect, useState } from 'react';
import { loadAdvisingResource } from '../../api/advisingApi';

export function useAdvisingResource(path, { keepPrevious = false } = {}) {
  const [state, setState] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadAdvisingResource(path, controller.signal)
      .then(data => { if (!controller.signal.aborted) setState({ path, revision, data }); })
      .catch(error => {
        if (!controller.signal.aborted) setState({ path, revision, error: error.response?.data?.message || 'Unable to load records. Please try again.' });
      });
    return () => controller.abort();
  }, [path, revision]);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const current = state?.path === path && (state?.revision === revision || keepPrevious) ? state : null;
  return { data: current?.data, error: current?.error, loading: !current, reload };
}
