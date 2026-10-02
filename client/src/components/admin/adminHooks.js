import { useEffect, useRef, useState } from 'react';
export function errorMessage(error) {
  return error.response?.data?.message || (error.code === 'ECONNABORTED' ? 'The request timed out. Please retry.' : 'Unable to reach the server. Please try again.');
}
export function useResource(loader, params) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [version, setVersion] = useState(0);
  const serialized = JSON.stringify(params);
  const signature = serialized + ':' + version;
  useEffect(() => {
    const controller = new AbortController();
    loader(JSON.parse(serialized), controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ loading: false, data, error: '', signature });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorMessage(error), signature });
    });
    return () => controller.abort();
  }, [loader, serialized, signature]);
  function reload() { setState({ loading: true, data: null, error: '' }); setVersion(v => v + 1); }
  return { ...(state.signature === signature ? state : { loading: true, data: null, error: '' }), reload };
}
export function useSubmission(onSuccess) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(action) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { const result = await action(); onSuccess(result); }
    catch (failure) { setError(errorMessage(failure)); }
    finally { lock.current = false; setBusy(false); }
  }
  return { busy, error, submit };
}
export const displayDate = value => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
export const displayDeadline = value => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
