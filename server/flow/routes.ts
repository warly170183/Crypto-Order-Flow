import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Radar } from '../radar';
import type { FlowHub } from './hub';
import { TIMEFRAMES, type ViewOptions } from './session';

export const DEFAULT_HOURS = 4;
const TICK_MS = 500;
const BEAT_MS = 15_000;
const SYMBOL = /^[A-Z0-9]{1,15}$/;

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

export interface ParsedView {
  symbol: string;
  view: ViewOptions;
  hours: number;
}

/** Reads and checks the query of a stream request; the error text is meant for the person. */
export function parseView(q: URLSearchParams): ParsedView | string {
  const symbol = (q.get('symbol') ?? '').toUpperCase();
  if (!SYMBOL.test(symbol)) return 'symbol is missing or not valid';
  const tf = Number(q.get('tf') ?? 300_000);
  if (!TIMEFRAMES.includes(tf)) return `tf must be one of ${TIMEFRAMES.join(', ')}`;
  const g = q.get('group') ?? 'auto';
  const group = g === 'auto' ? 'auto' : Number(g);
  if (group !== 'auto' && !(Number.isInteger(group) && group >= 1 && group <= 100_000)) return 'group must be auto or a whole number of ticks';
  const bars = Number(q.get('bars') ?? 40);
  if (!Number.isInteger(bars) || bars < 5 || bars > 120) return 'bars must be a whole number from 5 to 120';
  const ratio = Number(q.get('ratio') ?? 3);
  if (!(ratio >= 1.5 && ratio <= 10)) return 'ratio must be between 1.5 and 10';
  const hours = Number(q.get('hours') ?? DEFAULT_HOURS);
  if (!Number.isInteger(hours) || hours < 1 || hours > 12) return 'hours must be a whole number from 1 to 12';
  return { symbol, view: { tf, group, bars, ratio }, hours };
}

/** A control request must come from this app's own page: custom header, and an Origin (when sent) equal to the address. */
export function trusted(req: IncomingMessage, port: number): boolean {
  if (req.headers['x-cof'] !== '1') return false;
  const origin = req.headers.origin;
  return origin == null || origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 4096) throw new Error('too large');
    chunks.push(c as Buffer);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    throw new Error('not valid JSON');
  }
}

export interface RouteDeps {
  hub: FlowHub;
  radar: Radar;
  port: () => number;
  log: (msg: string) => void;
}

const instOf = (radar: Radar, symbol: string) => radar.snapshot().data?.assets.find(a => a.symbol === symbol)?.instId ?? null;

/** Handles /api/orderflow/*. Returns false when the path is not one of its own. */
export function handleFlow(req: IncomingMessage, res: ServerResponse, url: URL, d: RouteDeps): boolean {
  const path = url.pathname;
  if (!path.startsWith('/api/orderflow')) return false;
  const route = path.slice('/api/orderflow'.length) || '/';

  if (req.method === 'GET' && route === '/stream') {
    void stream(req, res, url, d);
    return true;
  }
  if (req.method === 'POST' && ['/recover', '/stop', '/close'].includes(route)) {
    void control(req, res, route, d);
    return true;
  }
  json(res, req.method === 'GET' ? 404 : 405, { error: 'use GET /api/orderflow/stream or POST /api/orderflow/recover|stop|close' });
  return true;
}

async function control(req: IncomingMessage, res: ServerResponse, route: string, d: RouteDeps) {
  if (!trusted(req, d.port())) return json(res, 403, { error: 'this request did not come from the app' });
  try {
    const b = await body(req);
    const symbol = String(b.symbol ?? '').toUpperCase();
    if (!SYMBOL.test(symbol)) return json(res, 400, { error: 'symbol is missing or not valid' });
    const s = d.hub.get(symbol);
    if (!s) return json(res, 404, { error: `${symbol} is not being watched` });
    if (route === '/recover') {
      const hours = Number(b.hours ?? DEFAULT_HOURS);
      if (!Number.isInteger(hours) || hours < 1 || hours > 12) return json(res, 400, { error: 'hours must be a whole number from 1 to 12' });
      s.startRecovery(hours);
    } else if (route === '/stop') s.stopRecovery();
    else d.hub.close(symbol);
    json(res, 200, { ok: true });
  } catch (e) {
    json(res, 400, { error: e instanceof Error ? e.message : 'bad request' });
  }
}

async function stream(req: IncomingMessage, res: ServerResponse, url: URL, d: RouteDeps) {
  const p = parseView(url.searchParams);
  if (typeof p === 'string') return json(res, 400, { error: p });
  const instId = instOf(d.radar, p.symbol);
  if (!instId) return json(res, 404, { error: `${p.symbol} is not on the board` });

  let closed = false;
  req.on('close', () => {
    closed = true;
  });
  let session;
  try {
    session = await d.hub.open(p.symbol, instId);
  } catch (e) {
    return json(res, 502, { error: `OKX did not answer: ${e instanceof Error ? e.message : e}` });
  }
  if (closed) return;
  session.viewers++;
  if (session.recovery.hours === 0) session.startRecovery(p.hours);

  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write('retry: 2000\n\n');
  let last = '';
  let lastSent = 0;
  let lastBeat = Date.now();
  const end = (why?: string) => {
    clearInterval(timer);
    session.viewers = Math.max(0, session.viewers - 1);
    if (why && !res.writableEnded) res.write(`event: closed\ndata: ${JSON.stringify({ reason: why })}\n\n`);
    if (!res.writableEnded) res.end();
  };
  const tick = () => {
    if (closed || res.destroyed) return end();
    if (session.disposed || d.hub.get(p.symbol) !== session) return end('this perpetual was closed to make room for another');
    const sock = d.hub.socket();
    const status = session.status(sock.state, sock.lastMessageAt);
    const token = `${session.token()}|${status.stale}|${status.socket}|${Math.floor(Date.now() / 5000)}`;
    const now = Date.now();
    if (token === last) {
      if (now - lastBeat > BEAT_MS) {
        res.write(': beat\n\n');
        lastBeat = now;
      }
      return;
    }
    last = token;
    lastBeat = now;
    // Never faster than twice a second, even on a busy coin.
    if (now - lastSent < TICK_MS - 50) return;
    lastSent = now;
    try {
      res.write(`data: ${JSON.stringify(session.view(p.view, sock.state, sock.lastMessageAt))}\n\n`);
    } catch (e) {
      d.log(`stream for ${p.symbol} failed: ${e instanceof Error ? e.message : e}`);
      end();
    }
  };
  const timer = setInterval(tick, TICK_MS);
  timer.unref?.();
  tick();
}
