'use client';

import { useCallback, useEffect, useState } from 'react';

export type ApiState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'denied' }
  | { status: 'forbidden'; correlationId?: string }
  | { status: 'error'; correlationId?: string };

export function useApi<T>(url: string) {
  const [state, setState] = useState<ApiState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch(url, { cache: 'no-store', signal: abort.signal });
        const correlationId = response.headers.get('x-correlation-id') ?? undefined;
        if (response.status === 401) {
          if (!abort.signal.aborted) setState({ status: 'denied' });
          return;
        }
        if (response.status === 403) {
          if (!abort.signal.aborted) setState({ status: 'forbidden', correlationId });
          return;
        }
        if (!response.ok) throw new Error('Request failed');
        const data = (await response.json()) as T;
        if (!abort.signal.aborted) setState({ status: 'ready', data });
      } catch {
        if (!abort.signal.aborted) setState({ status: 'error' });
      }
    })();
    return () => abort.abort();
  }, [url, attempt]);

  return { state, reload };
}
