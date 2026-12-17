import { useEffect, useRef, useState } from 'react';

type Loaded<T> = { key: string; data: T | null; error: string; failure: unknown };

/**
 * Loads data for a component and reloads it whenever `deps` change. The request of a superseded
 * load is aborted, and data loaded for other deps is never returned, so callers need no staleness checks.
 * Pass `null` as the loader while the request cannot be made yet. With `keepPrevious` the last data stays
 * visible while data for new deps loads (e.g. a filtered table), instead of reading as loading.
 */
export function useApiResource<T>(
  load: ((signal: AbortSignal) => Promise<T>) | null,
  deps: unknown[],
  fallback = 'Data could not be loaded.',
  keepPrevious = false,
) {
  const key = JSON.stringify(deps);
  const [state, setState] = useState<Loaded<T>>({ key: '', data: null, error: '', failure: null });
  const [attempt, setAttempt] = useState(0);
  const loader = useRef(load);
  const message = useRef(fallback);
  useEffect(() => {
    loader.current = load;
    message.current = fallback;
  });
  const enabled = load !== null;

  useEffect(() => {
    const run = loader.current;
    if (!run) return undefined;
    const controller = new AbortController();
    run(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key, data, error: '', failure: null });
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        const error = failure instanceof Error ? failure.message : message.current;
        setState((current) => ({ key, data: current.key === key ? current.data : null, error, failure }));
      },
    );
    return () => controller.abort();
  }, [key, attempt, enabled]);

  const current = state.key === key;
  return {
    data: current || (keepPrevious && !state.error) ? state.data : null,
    loading: enabled && !current,
    error: current ? state.error : '',
    failure: current ? state.failure : null,
    reload: () => {
      setState((value) => (value.error ? { key: '', data: null, error: '', failure: null } : value));
      setAttempt((value) => value + 1);
    },
    setData: (data: T) => setState({ key, data, error: '', failure: null }),
  };
}
