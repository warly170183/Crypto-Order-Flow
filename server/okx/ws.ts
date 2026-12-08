import WebSocket from 'ws';

export type SocketState = 'connecting' | 'open' | 'closed';

export interface Arg {
  channel: string;
  instId: string;
}

export interface SocketOptions {
  url: string;
  label: string;
  /** Builds the connection; replaced in tests. */
  factory?: (url: string) => WebSocket;
  onMessage: (msg: Record<string, unknown>) => void;
  onState?: (state: SocketState) => void;
  now?: () => number;
  log?: (msg: string) => void;
}

const PING_AFTER = 20_000;
const DEAD_AFTER = 40_000;
const BACKOFF = [1000, 2000, 4000, 8000, 15_000, 30_000];

/**
 * One OKX WebSocket: subscribes, answers the idle rule with ping/pong, and reconnects with growing waits.
 * Subscriptions are remembered and sent again after every reconnect.
 */
export class OkxSocket {
  private ws: WebSocket | null = null;
  private args = new Map<string, Arg>();
  private stopped = true;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watch: ReturnType<typeof setInterval> | null = null;
  private lastRecv = 0;
  private openedAt = 0;
  state: SocketState = 'closed';
  lastMessageAt = 0;

  constructor(private readonly o: SocketOptions) {}

  private now() {
    return (this.o.now ?? Date.now)();
  }

  private setState(s: SocketState) {
    if (this.state === s) return;
    this.state = s;
    this.o.onState?.(s);
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
    this.watch = setInterval(() => this.check(), 5000);
    this.watch.unref?.();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.watch) clearInterval(this.watch);
    this.timer = this.watch = null;
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.removeAllListeners();
      ws?.on('error', () => {});
      ws?.close();
    } catch {
      /* already closed */
    }
    this.setState('closed');
  }

  private key = (a: Arg) => `${a.channel}|${a.instId}`;

  subscribe(arg: Arg) {
    this.args.set(this.key(arg), arg);
    this.send({ op: 'subscribe', args: [arg] });
  }

  unsubscribe(arg: Arg) {
    if (!this.args.delete(this.key(arg))) return;
    this.send({ op: 'unsubscribe', args: [arg] });
  }

  has(arg: Arg) {
    return this.args.has(this.key(arg));
  }

  private send(body: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(body));
  }

  private connect() {
    if (this.stopped) return;
    this.setState('connecting');
    const ws = (this.o.factory ?? ((u: string) => new WebSocket(u)))(this.o.url);
    this.ws = ws;
    ws.on('open', () => {
      if (this.ws !== ws) return;
      this.openedAt = this.lastRecv = this.now();
      this.setState('open');
      if (this.args.size) ws.send(JSON.stringify({ op: 'subscribe', args: [...this.args.values()] }));
    });
    ws.on('message', raw => {
      this.lastRecv = this.lastMessageAt = this.now();
      const text = String(raw);
      if (text === 'pong') return;
      try {
        this.o.onMessage(JSON.parse(text));
      } catch (e) {
        this.o.log?.(`${this.o.label}: unreadable message (${e instanceof Error ? e.message : e})`);
      }
    });
    const drop = (why: string) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.setState('closed');
      if (this.stopped) return;
      // A connection that held for a while starts the waits again from the shortest.
      if (this.now() - this.openedAt > 30_000) this.attempt = 0;
      const wait = BACKOFF[Math.min(this.attempt++, BACKOFF.length - 1)];
      this.o.log?.(`${this.o.label}: disconnected (${why}); retrying in ${wait / 1000}s`);
      this.timer = setTimeout(() => this.connect(), wait);
    };
    ws.on('close', (code: number) => drop(`code ${code}`));
    ws.on('error', (e: Error) => {
      try {
        ws.terminate();
      } catch {
        /* closing anyway */
      }
      drop(e.message);
    });
  }

  private check() {
    if (this.stopped || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const idle = this.now() - this.lastRecv;
    if (idle > DEAD_AFTER) {
      this.ws.terminate();
    } else if (idle > PING_AFTER) {
      this.ws.send('ping');
    }
  }
}
