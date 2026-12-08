import type { FlowStatus, FpBar, OrderFlowView, TradeProfile } from '../../src/data/flowTypes';
import { buildBars, buildProfile, levelPrice, lowerBound, type BarOptions } from '../../src/model/footprint';
import type { OkxClient } from '../okx/http';
import { baseQty, type Instrument } from '../okx/instruments';
import { OrderBook } from './book';
import { TradeBook, type Trade } from './tradebook';

const HISTORY = '/market/history-trades';
const PAGE = 300;
const MAX_HOURS = 12;
const STALE_MS = 30_000;
const HOLE_TRIES = 3;
const KEEP_MS = (MAX_HOURS + 1) * 3_600_000;

export const TIMEFRAMES = [60_000, 300_000, 900_000, 3_600_000];

export interface SessionDeps {
  okx: OkxClient;
  now: () => number;
  log: (msg: string) => void;
}

export interface ViewOptions {
  tf: number;
  /** Price grouping in ticks, or 'auto'. */
  group: number | 'auto';
  bars: number;
  ratio: number;
}

interface RawTrade {
  tradeId: string;
  px: string;
  sz: string;
  side: string;
  ts: string;
}

interface BarCache {
  version: number;
  boundary: number;
  boundaryIdx: number;
  closed: FpBar[];
}

/** 1, 2, 5, 10, 20, 50... */
export function niceTicks(raw: number): number {
  if (!(raw > 1)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * pow;
}

/** Everything held about one perpetual: trades, order book, the recovery of older trades, and the views built from them. */
export class FlowSession {
  readonly book = new TradeBook();
  readonly ob: OrderBook;
  disposed = false;
  viewers = 0;
  touched = 0;
  lastTradeAt: number | null = null;
  lastBookAt: number | null = null;
  recovery: FlowStatus['recovery'];
  private cursor: string | null = null;
  private subscribed = false;
  private wake: (() => void) | null = null;
  private tries = new Map<string, number>();
  private caches = new Map<string, BarCache>();
  private profile: { key: string; at: number; count: number; version: number; value: TradeProfile | null } | null = null;
  private lastFlush = 0;
  private pagesSinceFlush = 0;

  constructor(
    readonly symbol: string,
    readonly inst: Instrument,
    private readonly deps: SessionDeps,
  ) {
    this.ob = new OrderBook(inst);
    this.recovery = { running: false, done: false, hours: 0, targetFrom: 0, oldest: null, fetched: 0, error: null };
    this.touched = deps.now();
    void this.run();
  }

  // ---- live input -------------------------------------------------------------------------------

  onSubscribed() {
    this.subscribed = true;
    this.poke();
  }

  onTrades(rows: RawTrade[]) {
    for (const r of rows) {
      const tr = this.parse(r);
      if (tr) this.book.addLive(tr);
      if (tr) this.lastTradeAt = tr.t;
    }
  }

  private parse(r: RawTrade): Trade | null {
    const id = Number(r.tradeId);
    const t = Number(r.ts);
    const px = Number(r.px);
    const sz = Number(r.sz);
    if (!Number.isFinite(id) || !Number.isFinite(t) || !(px > 0) || !(sz > 0)) return null;
    return { id, t, px, q: baseQty(this.inst, sz), side: r.side === 'buy' ? 1 : 0 };
  }

  // ---- recovery of older trades -------------------------------------------------------------------

  startRecovery(hours: number) {
    const h = Math.max(1, Math.min(MAX_HOURS, Math.round(hours)));
    const targetFrom = this.deps.now() - h * 3_600_000;
    this.book.flush();
    this.recovery = {
      running: true,
      done: false,
      hours: h,
      targetFrom,
      oldest: this.book.first,
      fetched: this.recovery.fetched,
      error: null,
    };
    // Continue from the oldest trade held; with nothing held, from the newest the history has.
    this.cursor = this.book.firstId != null ? String(this.book.firstId) : null;
    if (this.book.first != null && this.book.first <= targetFrom) this.recovery = { ...this.recovery, running: false, done: true };
    this.poke();
  }

  stopRecovery() {
    this.book.flush();
    this.recovery = { ...this.recovery, running: false };
  }

  private poke() {
    this.wake?.();
  }

  private sleep(ms: number) {
    return new Promise<void>(resolve => {
      const t = setTimeout(() => {
        this.wake = null;
        resolve();
      }, ms);
      t.unref?.();
      this.wake = () => {
        clearTimeout(t);
        this.wake = null;
        resolve();
      };
    });
  }

  private async run() {
    let fails = 0;
    while (!this.disposed) {
      try {
        if (this.recovery.running && this.subscribed) await this.recoverPage();
        else if (this.subscribed && this.nextHole()) await this.fillHolePage();
        else {
          if (this.book.pending) this.book.flush();
          await this.sleep(1000);
        }
        fails = 0;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        fails++;
        if (this.recovery.running) this.recovery = { ...this.recovery, error: msg };
        this.deps.log(`Flow ${this.symbol}: ${msg}`);
        if (this.recovery.running && fails >= 5) this.recovery = { ...this.recovery, running: false };
        await this.sleep(Math.min(30_000, 2000 * fails));
      }
    }
  }

  private async page(after: string | null): Promise<Trade[]> {
    const rows = await this.deps.okx.get<RawTrade>(HISTORY, { instId: this.inst.instId, type: 1, limit: PAGE, ...(after ? { after } : {}) });
    return rows.map(r => this.parse(r)).filter((t): t is Trade => t != null);
  }

  private async recoverPage() {
    const trades = await this.page(this.cursor);
    if (this.disposed) return;
    if (!trades.length) {
      // The history has nothing older: what is held is all there is.
      this.book.flush();
      this.recovery = { ...this.recovery, running: false, done: true, error: null };
      return;
    }
    this.book.addHistory(trades);
    const oldest = trades[trades.length - 1];
    this.cursor = String(oldest.id);
    this.recovery = {
      ...this.recovery,
      oldest: Math.min(oldest.t, this.recovery.oldest ?? oldest.t),
      fetched: this.recovery.fetched + trades.length,
      error: null,
    };
    this.pagesSinceFlush++;
    const now = this.deps.now();
    const reached = oldest.t <= this.recovery.targetFrom;
    if (reached || this.pagesSinceFlush >= 15 || now - this.lastFlush > 3000) {
      this.book.flush();
      this.book.trimBefore(now - KEEP_MS);
      this.pagesSinceFlush = 0;
      this.lastFlush = now;
    }
    if (reached) this.recovery = { ...this.recovery, running: false, done: true };
  }

  private nextHole() {
    return this.book.holes.find(h => (this.tries.get(`${h.afterId}-${h.beforeId}`) ?? 0) < HOLE_TRIES) ?? null;
  }

  private holeCursor: { key: string; after: string } | null = null;

  /** Fetches the trades missing inside one hole, newest first, a page at a time. */
  private async fillHolePage() {
    const hole = this.nextHole();
    if (!hole) return;
    const key = `${hole.afterId}-${hole.beforeId}`;
    if (this.holeCursor?.key !== key) this.holeCursor = { key, after: String(hole.beforeId) };
    const trades = await this.page(this.holeCursor.after);
    if (this.disposed) return;
    const needed = trades.filter(t => t.id > hole.afterId && t.id < hole.beforeId);
    this.book.addHistory(needed);
    const oldest = trades[trades.length - 1];
    const finished = !trades.length || oldest.id <= hole.afterId + 1;
    if (finished) {
      this.book.flush();
      this.holeCursor = null;
      // A hole that is still there after being filled is counted as a failed try.
      if (this.book.holes.some(h => `${h.afterId}-${h.beforeId}` === key)) this.tries.set(key, (this.tries.get(key) ?? 0) + 1);
      else this.tries.delete(key);
    } else {
      this.holeCursor.after = String(oldest.id);
    }
  }

  // ---- order book ----------------------------------------------------------------------------------

  onBooks(action: string | undefined, rows: Array<Record<string, unknown>>): 'ok' | 'resync' {
    let result: 'ok' | 'resync' = 'ok';
    for (const d of rows) {
      const r = this.ob.apply(action, d as never, this.deps.now());
      if (r === 'resync') result = 'resync';
      else this.lastBookAt = this.deps.now();
    }
    return result;
  }

  // ---- state ---------------------------------------------------------------------------------------

  status(socket: FlowStatus['socket'], lastMessageAt: number): FlowStatus {
    const now = this.deps.now();
    return {
      symbol: this.symbol,
      socket,
      trades: this.book.length,
      from: this.book.first,
      to: this.book.last,
      recovery: this.recovery,
      holes: this.book.holes.map(h => ({ from: h.fromT, to: h.toT, missing: h.missing })),
      coverage: this.book.coverage(),
      stale: socket !== 'open' || !lastMessageAt || now - lastMessageAt > STALE_MS,
      lastTradeAt: this.lastTradeAt,
    };
  }

  /** Changes whenever a view would look different. */
  token(): string {
    return `${this.book.count}-${this.book.version}-${this.ob.updatedAt ?? 0}-${this.recovery.fetched}-${this.recovery.running ? 1 : 0}-${this.recovery.error ?? ''}`;
  }

  private autoGroup(tf: number): number {
    const b = this.book;
    if (!b.length) return 1;
    const since = (b.last ?? 0) - tf * 2;
    let i = lowerBound(b.ts, b.length, since);
    if (b.length - i < 50) i = Math.max(0, b.length - 200);
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = i; k < b.length; k++) {
      if (b.px[k] < lo) lo = b.px[k];
      if (b.px[k] > hi) hi = b.px[k];
    }
    return niceTicks((hi - lo) / this.inst.tickSz / 10);
  }

  private options(tf: number, groupTicks: number, ratio: number, now: number): BarOptions {
    return {
      tf,
      tickSize: this.inst.tickSz,
      groupTicks,
      ratio,
      holes: this.book.holes.map(h => ({ fromT: h.fromT, toT: h.toT })),
      now,
      coverFrom: this.book.first ?? 0,
    };
  }

  private barsFor(o: BarOptions): FpBar[] {
    const b = this.book;
    const key = `${o.tf}|${o.groupTicks}|${o.ratio}`;
    const boundary = Math.floor(o.now / o.tf) * o.tf;
    let c = this.caches.get(key);
    if (!c || c.version !== b.version || c.boundary > boundary) {
      c = { version: b.version, boundary: 0, boundaryIdx: 0, closed: [] };
      this.caches.set(key, c);
    }
    if (boundary > c.boundary) {
      const upTo = lowerBound(b.ts, b.length, boundary);
      if (upTo > c.boundaryIdx) {
        const start = c.closed.length ? c.closed[c.closed.length - 1].cvd : 0;
        c.closed.push(...buildBars(b, c.boundaryIdx, upTo, { ...o, now: boundary }, start));
        c.boundaryIdx = upTo;
      }
      c.boundary = boundary;
    }
    const start = c.closed.length ? c.closed[c.closed.length - 1].cvd : 0;
    const tail = buildBars(b, c.boundaryIdx, b.length, o, start);
    // Late trades can make a closed bar look open for a moment; the flag follows the clock.
    return [...c.closed, ...tail];
  }

  private profileFor(groupTicks: number): TradeProfile | null {
    const b = this.book;
    const now = this.deps.now();
    const key = `${groupTicks}`;
    const p = this.profile;
    if (p && p.key === key && (p.version === b.version && (b.count === p.count || now - p.at < 1000))) return p.value;
    const value = buildProfile(b, 0, b.length, this.inst.tickSz, groupTicks);
    this.profile = { key, at: now, count: b.count, version: b.version, value };
    return value;
  }

  view(o: ViewOptions, socket: FlowStatus['socket'], lastMessageAt: number): OrderFlowView {
    const now = this.deps.now();
    const groupTicks = o.group === 'auto' ? this.autoGroup(o.tf) : o.group;
    const opts = this.options(o.tf, groupTicks, o.ratio, now);
    const all = this.book.length ? this.barsFor(opts) : [];
    return {
      symbol: this.symbol,
      tf: o.tf,
      groupTicks,
      group: levelPrice(groupTicks, this.inst.tickSz),
      tickSize: this.inst.tickSz,
      ratio: o.ratio,
      now,
      bars: all.slice(-o.bars),
      profile: this.profileFor(groupTicks),
      book: this.ob.view(),
      status: this.status(socket, lastMessageAt),
    };
  }

  dispose() {
    this.disposed = true;
    this.poke();
    this.caches.clear();
  }
}
