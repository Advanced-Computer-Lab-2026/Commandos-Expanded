import { useState, useEffect, useCallback } from 'react';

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

  const reload = useCallback(async (signal) => {
    setState(s => ({ ...s, loading: true, error: null }));
    try {
      const data = await resourceFn(query, signal);
      setState({ data, loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: err.response?.data?.message ?? err.message ?? 'Request failed.' });
    }
  }, [resourceFn]);

  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  return { ...state, reload };
}

export function useSubmission(onSuccess) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (operation) => {
    setBusy(true);
    setError(null);
    try {
      const result = await operation();
      await onSuccess?.(result);
    } catch (err) {
      setError(err.response?.data?.message ?? err.message ?? 'Request failed.');
    } finally {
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
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function displayDeadline(date) {
  if (!date) return '—';
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function errorMessage(error) {
  return error?.response?.data?.message ?? error?.message ?? 'An unexpected error occurred.';
}
