import type { BookLevel, BookView } from '../../src/data/flowTypes';
import type { Instrument } from '../okx/instruments';
import { baseQty } from '../okx/instruments';

interface BooksData {
  asks?: string[][];
  bids?: string[][];
  ts?: string;
  seqId?: number;
  prevSeqId?: number;
}

export type ApplyResult = 'ok' | 'resync';

/**
 * Local copy of the OKX `books` channel: one snapshot, then updates that must follow each other by seqId.
 * Any break in the sequence asks for a new snapshot; the book is not shown meanwhile.
 */
export class OrderBook {
  private bids = new Map<number, number>();
  private asks = new Map<number, number>();
  private seq: number | null = null;
  state: BookView['state'] = 'off';
  updatedAt: number | null = null;

  constructor(private readonly inst: Instrument) {}

  reset() {
    this.bids.clear();
    this.asks.clear();
    this.seq = null;
    this.state = 'resync';
  }

  off() {
    this.reset();
    this.state = 'off';
  }

  apply(action: string | undefined, d: BooksData, now: number): ApplyResult {
    const seqId = d.seqId;
    const prev = d.prevSeqId;
    if (action === 'snapshot') {
      this.bids.clear();
      this.asks.clear();
      this.put(this.bids, d.bids);
      this.put(this.asks, d.asks);
      this.seq = seqId ?? null;
      this.state = 'live';
      this.updatedAt = now;
      return this.crossed() ? this.broken() : 'ok';
    }
    if (this.seq == null || seqId == null || prev == null) return this.broken();
    const empty = !(d.bids?.length || d.asks?.length);
    if (empty && prev === seqId) {
      // Heartbeat: the book did not change.
      if (seqId !== this.seq) return this.broken();
      this.updatedAt = now;
      return 'ok';
    }
    // After maintenance OKX may restart the sequence: seqId drops below prevSeqId.
    const reset = seqId < prev;
    if (!reset && prev !== this.seq) return this.broken();
    this.put(this.bids, d.bids);
    this.put(this.asks, d.asks);
    this.seq = seqId;
    this.updatedAt = now;
    return this.crossed() ? this.broken() : 'ok';
  }

  private broken(): ApplyResult {
    this.reset();
    return 'resync';
  }

  private put(side: Map<number, number>, rows: string[][] | undefined) {
    for (const r of rows ?? []) {
      const p = Number(r[0]);
      const sz = Number(r[1]);
      if (!Number.isFinite(p) || !Number.isFinite(sz)) continue;
      if (sz === 0) side.delete(p);
      else side.set(p, sz);
    }
  }

  private crossed() {
    if (!this.bids.size || !this.asks.size) return false;
    return Math.max(...this.bids.keys()) >= Math.min(...this.asks.keys());
  }

  view(depth = 14): BookView {
    if (this.state !== 'live') return { bids: [], asks: [], mid: null, spread: null, imbalance: null, state: this.state, updatedAt: this.updatedAt };
    const side = (m: Map<number, number>, up: boolean): BookLevel[] => {
      const prices = [...m.keys()].sort((a, b) => (up ? a - b : b - a)).slice(0, depth);
      let cum = 0;
      return prices.map(p => {
        const q = baseQty(this.inst, m.get(p)!);
        cum += q;
        return { p, q, cum };
      });
    };
    const bids = side(this.bids, false);
    const asks = side(this.asks, true);
    const bid = bids[0]?.p;
    const ask = asks[0]?.p;
    const b = bids[bids.length - 1]?.cum ?? 0;
    const a = asks[asks.length - 1]?.cum ?? 0;
    return {
      bids,
      asks,
      mid: bid != null && ask != null ? (bid + ask) / 2 : null,
      spread: bid != null && ask != null ? ask - bid : null,
      imbalance: a + b > 0 ? (b - a) / (b + a) : null,
      state: 'live',
      updatedAt: this.updatedAt,
    };
  }
}
