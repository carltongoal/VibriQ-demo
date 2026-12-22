import { useEffect, useState } from 'react';
import type { DashboardData } from '../types';
import { fetchDashboardData } from './api';

const POLL_INTERVAL_MS = 5000;
const REQUEST_TIMEOUT_MS = 10_000;

interface LiveData {
  data: DashboardData | null;
  error: string | null;
}

/** Polls the backend. After a failure the last good data is kept alongside the error. */
export function useDashboardData(enabled: boolean): LiveData {
  const [state, setState] = useState<LiveData>({ data: null, error: null });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
        const data = await fetchDashboardData(AbortSignal.any([controller.signal, timeout]));
        setState({ data, error: null });
      } catch (e) {
        if (controller.signal.aborted) return;
        const error = e instanceof Error ? e.message : 'Request failed';
        setState((previous) => ({ data: previous.data, error }));
      }
      if (!controller.signal.aborted) {
        timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
      }
    }

    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [enabled]);

  return state;
}
