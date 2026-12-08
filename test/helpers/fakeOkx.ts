import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

export interface FakeTrade {
  id: number;
  ts: number;
  px: number;
  sz: number;
  side: 'buy' | 'sell';
}

/** A stand-in for OKX: two WebSocket paths and the history route, over a store of trades the test controls. */
export async function fakeOkx(initial: number, opts: { spacingMs?: number; limitCap?: number } = {}) {
  const spacing = opts.spacingMs ?? 1000;
  const store: FakeTrade[] = [];
  let next = 5000;
  const start = Date.now() - initial * spacing;
  for (let i = 0; i < initial; i++) store.push({ id: next++, ts: start + i * spacing, px: 100 + (i % 7) * 0.1, sz: 1 + (i % 3), side: i % 2 ? 'buy' : 'sell' });

  const http = createServer();
  const business = new WebSocketServer({ noServer: true });
  const pub = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req, sock, head) => {
    const wss = req.url?.endsWith('/business') ? business : pub;
    wss.handleUpgrade(req, sock, head, ws => wss.emit('connection', ws, req));
  });
  const subs = { trades: new Set<WebSocket>(), books: new Set<WebSocket>() };
  const log: string[] = [];
  let bookSeq = 100;
  const snapshot = () => ({
    arg: { channel: 'books', instId: 'TEST-USDT-SWAP' },
    action: 'snapshot',
    data: [{ asks: [['100.5', '10', '0', '1']], bids: [['100', '10', '0', '1']], ts: String(Date.now()), seqId: bookSeq, prevSeqId: -1 }],
  });
  business.on('connection', ws => {
    ws.on('message', raw => {
      const m = JSON.parse(String(raw));
      if (m.op === 'subscribe') {
        for (const a of m.args) {
          subs.trades.add(ws);
          ws.send(JSON.stringify({ event: 'subscribe', arg: a }));
        }
      }
    });
    ws.on('close', () => subs.trades.delete(ws));
  });
  pub.on('connection', ws => {
    ws.on('message', raw => {
      const text = String(raw);
      if (text === 'ping') return ws.send('pong');
      const m = JSON.parse(text);
      log.push(`${m.op}:${m.args?.[0]?.channel}`);
      if (m.op === 'subscribe') {
        for (const a of m.args) {
          subs.books.add(ws);
          ws.send(JSON.stringify({ event: 'subscribe', arg: a }));
          bookSeq++;
          ws.send(JSON.stringify(snapshot()));
        }
      }
      if (m.op === 'unsubscribe') subs.books.delete(ws);
    });
    ws.on('close', () => subs.books.delete(ws));
  });
  await new Promise<void>(r => http.listen(0, '127.0.0.1', r));
  const port = (http.address() as AddressInfo).port;

  const raw = (t: FakeTrade) => ({ instId: 'TEST-USDT-SWAP', tradeId: String(t.id), px: String(t.px), sz: String(t.sz), side: t.side, ts: String(t.ts), source: '0' });

  const okx = {
    stats: { requests: 0, rateLimited: 0 },
    calls: [] as string[],
    async get(route: string, p: Record<string, string | number> = {}) {
      okx.calls.push(route);
      if (route === '/public/instruments') return [{ instId: 'TEST-USDT-SWAP', ctVal: '0.01', ctMult: '1', ctValCcy: 'BTC', tickSz: '0.1', ctType: 'linear' }];
      if (route === '/market/history-trades') {
        const after = p.after != null ? Number(p.after) : Infinity;
        const limit = Math.min(Number(p.limit), opts.limitCap ?? 300);
        return store.filter(t => t.id < after).slice(-limit).reverse().map(raw);
      }
      return [];
    },
  };

  return {
    port,
    okx: okx as never,
    urls: { business: `ws://127.0.0.1:${port}/ws/v5/business`, public: `ws://127.0.0.1:${port}/ws/v5/public` },
    store,
    log,
    /** Adds trades to the store; `live` also pushes them to subscribers. */
    add(n: number, live: boolean) {
      for (let i = 0; i < n; i++) {
        const t: FakeTrade = { id: next++, ts: Date.now(), px: 100 + (i % 5) * 0.1, sz: 1, side: i % 2 ? 'buy' : 'sell' };
        store.push(t);
        if (live) for (const ws of subs.trades) ws.send(JSON.stringify({ arg: { channel: 'trades-all', instId: 'TEST-USDT-SWAP' }, data: [raw(t)] }));
      }
    },
    dropTradeClients() {
      for (const ws of subs.trades) ws.terminate();
    },
    sendBooks(msg: unknown) {
      for (const ws of subs.books) ws.send(JSON.stringify(msg));
    },
    get bookSeq() {
      return bookSeq;
    },
    async close() {
      for (const ws of [...subs.trades, ...subs.books]) ws.terminate();
      business.close();
      pub.close();
      await new Promise(r => http.close(r));
    },
  };
}

export const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
export async function until(cond: () => boolean, ms = 8000, step = 25) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting for the condition');
    await wait(step);
  }
}
