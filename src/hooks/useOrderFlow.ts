import { useCallback, useEffect, useRef, useState } from 'react';
import type { OrderFlowView } from '../data/flowTypes';

export interface FlowOpts {
  tf: number;
  group: 'auto' | number;
  bars: number;
  ratio: number;
}

export type Conn = 'connecting' | 'live' | 'retrying' | 'closed' | 'blocked' | 'error';

export interface FlowState {
  view: OrderFlowView | null;
  conn: Conn;
  /** Why the engine closed this perpetual, or why it refused. */
  reason: string | null;
}

const CHANNEL = 'cof-orderflow';
const tabId = Math.random().toString(36).slice(2);

/**
 * The live order flow of one perpetual, from the local engine. Only one tab streams at a time:
 * opening another tab hands the stream to it, and the older one says so instead of competing.
 */
export function useOrderFlow(symbol: string, o: FlowOpts, hours: number) {
  const [state, setState] = useState<FlowState>({ view: null, conn: 'connecting', reason: null });
  const [claim, setClaim] = useState(0);
  const blocked = useRef(false);
  const firstHours = useRef(hours);

  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(CHANNEL);
      bc.onmessage = e => {
        if (e.data?.type === 'claim' && e.data.id !== tabId) {
          blocked.current = true;
          setState(s => ({ ...s, conn: 'blocked' }));
          setClaim(c => c + 1);
        }
      };
      blocked.current = false;
      bc.postMessage({ type: 'claim', id: tabId });
    } catch {
      /* no BroadcastChannel: several tabs would each stream, which is allowed but wasteful */
    }
    return () => bc?.close();
  }, [symbol]);

  useEffect(() => {
    if (blocked.current) return;
    const q = new URLSearchParams({
      symbol,
      tf: String(o.tf),
      group: String(o.group),
      bars: String(o.bars),
      ratio: String(o.ratio),
      hours: String(firstHours.current),
    });
    const es = new EventSource(`/api/orderflow/stream?${q}`);
    setState(s => ({ ...s, conn: s.view ? 'retrying' : 'connecting', reason: null }));
    es.onmessage = e => {
      try {
        setState({ view: JSON.parse(e.data) as OrderFlowView, conn: 'live', reason: null });
      } catch {
        /* a broken frame is skipped; the next one replaces it */
      }
    };
    es.addEventListener('closed', e => {
      es.close();
      setState(s => ({ ...s, conn: 'closed', reason: JSON.parse((e as MessageEvent).data).reason }));
    });
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) setState(s => ({ ...s, conn: 'error' }));
      else setState(s => ({ ...s, conn: 'retrying' }));
    };
    return () => es.close();
  }, [symbol, o.tf, o.group, o.bars, o.ratio, claim]);

  const control = useCallback(
    async (what: 'recover' | 'stop' | 'close', extra: Record<string, unknown> = {}) => {
      try {
        const res = await fetch(`/api/orderflow/${what}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-cof': '1' },
          body: JSON.stringify({ symbol, ...extra }),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    [symbol],
  );

  /** Takes the stream back from another tab. */
  const useHere = useCallback(() => {
    blocked.current = false;
    try {
      const bc = new BroadcastChannel(CHANNEL);
      bc.postMessage({ type: 'claim', id: tabId });
      bc.close();
    } catch {
      /* ignore */
    }
    setClaim(c => c + 1);
  }, []);

  return { ...state, control, useHere };
}
