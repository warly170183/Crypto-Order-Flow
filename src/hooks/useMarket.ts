import { useEffect, useRef, useState } from 'react';
import type { MarketData } from '../data/types';

export interface ServerStatus {
  mode: 'live';
  phase: 'starting' | 'loading' | 'ready' | 'offline' | 'error';
  total: number;
  loaded: number;
  stale: number;
  message: string | null;
  lastRefresh: number | null;
}

export interface MarketState {
  data: MarketData | null;
  status: ServerStatus | null;
  /** true when the local engine itself is not answering. */
  down: boolean;
}

const POLL_LOADING = 4_000;
const POLL_READY = 15_000;
const POLL_DOWN = 5_000;

/** Reads the board from the local engine. There is no other source and no simulated fallback. */
export function useMarket(): MarketState {
  const [state, setState] = useState<MarketState>({ data: null, status: null, down: false });
  const etag = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let loading = true;
    const later = (ms: number) => {
      clearTimeout(timer);
      if (!cancelled) timer = setTimeout(poll, ms);
    };

    const poll = async () => {
      try {
        const res = await fetch('/api/market/crypto', {
          headers: etag.current ? { 'if-none-match': etag.current } : {},
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        });
        if (cancelled) return;
        if (res.status === 304) {
          setState(s => (s.down ? { ...s, down: false } : s));
          return later(loading ? POLL_LOADING : POLL_READY);
        }
        const body = (await res.json()) as { status: ServerStatus; data: MarketData | null };
        if (cancelled) return;
        etag.current = res.headers.get('etag');
        loading = body.status.phase !== 'ready' || (body.data?.pending.length ?? 0) > 0;
        setState({ data: body.data, status: body.status, down: false });
        later(loading ? POLL_LOADING : POLL_READY);
      } catch {
        if (cancelled) return;
        etag.current = null;
        setState(s => ({ ...s, down: true }));
        later(POLL_DOWN);
      }
    };

    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return state;
}
