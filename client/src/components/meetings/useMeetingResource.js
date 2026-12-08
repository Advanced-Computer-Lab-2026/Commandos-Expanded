import { useCallback, useEffect, useState } from 'react';
import { meetingGet } from '../../api/advisingMeetingApi';

export function useMeetingResource(path, enabled = true) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const key = `${path}:${revision}`;
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    meetingGet(path, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ key, data, error: '' }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, data: null, error: error.response?.data?.message || 'Could not load meeting information.' }); });
    return () => controller.abort();
  }, [path, enabled, key]);
  return { data: enabled && result?.key === key ? result.data : null, error: enabled && result?.key === key ? result.error : '',
    loading: enabled && result?.key !== key, reload };
}
