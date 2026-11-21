import { formatDate, formatDateTime } from '../../utils/presentation';
import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * A hook to manage the state of an async resource fetch.
 * @param {Function} resourceFn - The API function to call.
 * @param {Object} query - The parameters for the API call.
 */
export function useResource(resourceFn, query = {}) {
  const [state, setState] = useState({
    data: null,
    loading: true,
    error: null,
  });

  const [version, setVersion] = useState(0);
  const serializedQuery = JSON.stringify(query);
  const signature = `${serializedQuery}:${version}`;
  const reload = useCallback(() => setVersion(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const fetchResource = async () => {
      try {
        const data = await resourceFn(JSON.parse(serializedQuery), controller.signal);
        if (!controller.signal.aborted) {
          setState({ data, loading: false, error: null, signature });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setState({ data: null, loading: false, error: err.response?.data?.message ?? err.message ?? 'Request failed.', signature });
        }
      }
    };
    fetchResource();
    return () => controller.abort();
  }, [resourceFn, serializedQuery, signature]);

  return state.signature === signature
    ? { ...state, reload }
    : { data: null, loading: true, error: null, reload };
}

export function useSubmission(onSuccess) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (operation) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await operation();
      await onSuccess?.(result);
    } catch (err) {
      setError(err.response?.data?.message ?? err.message ?? 'Request failed.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return { busy, error, submit };
}

/**
 * Formats a date for display in the admin UI.
 */
export function displayDate(date) {
  if (!date) return '—';
  return formatDate(date);
}

export function displayDeadline(date) {
  if (!date) return '—';
  return formatDateTime(date);
}

export function errorMessage(error) {
  return error?.response?.data?.message ?? error?.message ?? 'An unexpected error occurred.';
}
