import type WebSocket from 'ws';
import type { OkxClient } from '../okx/http';
import { fetchInstrument } from '../okx/instruments';
import { OkxSocket, type SocketState } from '../okx/ws';
import { FlowSession } from './session';

export const MAX_SESSIONS = 3;
const BUSINESS = 'wss://ws.okx.com/ws/v5/business';
const PUBLIC = 'wss://ws.okx.com/ws/v5/public';

export interface HubOptions {
  okx: OkxClient;
  now?: () => number;
  log?: (msg: string) => void;
  /** Where the sockets connect; replaced in tests. */
  urls?: { business: string; public: string };
  factory?: (url: string) => WebSocket;
  max?: number;
}

/**
 * The perpetuals being watched in detail (at most three), and the two OKX connections that feed them.
 * Connections open with the first perpetual and close with the last one.
 */
export class FlowHub {
  private readonly sessions = new Map<string, FlowSession>();
  private readonly opening = new Map<string, Promise<FlowSession>>();
  private business: OkxSocket | null = null;
  private pub: OkxSocket | null = null;
  private readonly now: () => number;
  private readonly log: (msg: string) => void;
  private lastResync = new Map<string, number>();

  constructor(private readonly o: HubOptions) {
    this.now = o.now ?? Date.now;
    this.log = o.log ?? (() => {});
  }

  private sockets() {
    if (!this.business) {
      this.business = new OkxSocket({
        url: this.o.urls?.business ?? BUSINESS,
        label: 'OKX business socket',
        factory: this.o.factory,
        now: this.now,
        log: this.log,
        onMessage: m => this.onBusiness(m),
      });
      this.pub = new OkxSocket({
        url: this.o.urls?.public ?? PUBLIC,
        label: 'OKX public socket',
        factory: this.o.factory,
        now: this.now,
        log: this.log,
        onMessage: m => this.onPublic(m),
      });
      this.business.start();
      this.pub.start();
    }
    return { business: this.business, pub: this.pub! };
  }

  private bySymbol(instId: string): FlowSession | undefined {
    for (const s of this.sessions.values()) if (s.inst.instId === instId) return s;
    return undefined;
  }

  private onBusiness(m: Record<string, unknown>) {
    const arg = m.arg as { channel?: string; instId?: string } | undefined;
    if (m.event === 'error') {
      this.log(`OKX business socket: error ${String(m.code)} ${String(m.msg)}`);
      return;
    }
    const s = arg?.instId ? this.bySymbol(arg.instId) : undefined;
    if (!s || arg?.channel !== 'trades-all') return;
    if (m.event === 'subscribe') s.onSubscribed();
    else if (Array.isArray(m.data)) s.onTrades(m.data as never);
  }

  private onPublic(m: Record<string, unknown>) {
    const arg = m.arg as { channel?: string; instId?: string } | undefined;
    if (m.event === 'error') {
      this.log(`OKX public socket: error ${String(m.code)} ${String(m.msg)}`);
      return;
    }
    const s = arg?.instId ? this.bySymbol(arg.instId) : undefined;
    if (!s || arg?.channel !== 'books' || !Array.isArray(m.data)) return;
    if (s.onBooks(m.action as string | undefined, m.data as never) === 'resync') this.resync(s);
  }

  /** Asks OKX for a fresh snapshot, at most once a second per perpetual. */
  private resync(s: FlowSession) {
    const last = this.lastResync.get(s.symbol) ?? 0;
    const arg = { channel: 'books', instId: s.inst.instId };
    this.lastResync.set(s.symbol, this.now());
    const again = () => {
      if (s.disposed || !this.pub) return;
      this.pub.unsubscribe(arg);
      this.pub.subscribe(arg);
    };
    if (this.now() - last < 1000) setTimeout(again, 1000).unref?.();
    else again();
  }

  get(symbol: string): FlowSession | undefined {
    const s = this.sessions.get(symbol);
    if (s) s.touched = this.now();
    return s;
  }

  /** A session without marking it as used: for read-only callers. */
  peek(symbol: string): FlowSession | undefined {
    return this.sessions.get(symbol);
  }

  list() {
    return [...this.sessions.keys()];
  }

  /** The session for a perpetual, created (and its channels subscribed) if needed. */
  open(symbol: string, instId: string): Promise<FlowSession> {
    const have = this.get(symbol);
    if (have) return Promise.resolve(have);
    const pending = this.opening.get(symbol);
    if (pending) return pending;
    const job = (async () => {
      const inst = await fetchInstrument(this.o.okx, instId);
      this.evictFor();
      const s = new FlowSession(symbol, inst, { okx: this.o.okx, now: this.now, log: this.log });
      this.sessions.set(symbol, s);
      const { business, pub } = this.sockets();
      business.subscribe({ channel: 'trades-all', instId });
      pub.subscribe({ channel: 'books', instId });
      s.ob.reset();
      return s;
    })().finally(() => this.opening.delete(symbol));
    this.opening.set(symbol, job);
    return job;
  }

  private evictFor() {
    while (this.sessions.size >= (this.o.max ?? MAX_SESSIONS)) {
      const oldest = [...this.sessions.values()].sort((a, b) => a.viewers - b.viewers || a.touched - b.touched)[0];
      this.close(oldest.symbol);
    }
  }

  close(symbol: string) {
    const s = this.sessions.get(symbol);
    if (!s) return;
    this.sessions.delete(symbol);
    this.business?.unsubscribe({ channel: 'trades-all', instId: s.inst.instId });
    this.pub?.unsubscribe({ channel: 'books', instId: s.inst.instId });
    s.dispose();
    if (!this.sessions.size) this.stopSockets();
  }

  private stopSockets() {
    this.business?.stop();
    this.pub?.stop();
    this.business = this.pub = null;
  }

  stopAll() {
    for (const k of [...this.sessions.keys()]) this.close(k);
    this.stopSockets();
  }

  socket(): { state: SocketState; lastMessageAt: number } {
    const b = this.business;
    // Both connections must be up for the view to count as current.
    const state: SocketState = b && this.pub && b.state === 'open' && this.pub.state === 'open' ? 'open' : b?.state === 'connecting' || this.pub?.state === 'connecting' ? 'connecting' : 'closed';
    const last = Math.min(b?.lastMessageAt || 0, this.pub?.lastMessageAt || 0);
    return { state, lastMessageAt: last };
  }
}
