import { BUILDUPS, WINDOWS, type BuildUpCode, type Side, type WindowId } from '../src/model/flow';
import { assetJson, assetText, boardJson, boardText, type Filters } from '../src/model/report';
import { selectUniverse, UNIVERSES, universeDef, type UniverseId } from '../src/model/universe';
import { buildFlow } from '../src/model/flow';
import type { Radar } from './radar';

export interface ApiReply {
  status: number;
  body: unknown;
  text?: boolean;
  etag?: string;
}

export const VERSION = '3.0.0';
export const APP_ID = 'cryptoorderflow';
const error = (status: number, message: string, extra?: Record<string, unknown>): ApiReply => ({
  status,
  body: { error: message, ...extra },
});

export function handleApi(path: string, query: URLSearchParams, radar: Radar, ifNoneMatch?: string, extra: { hub?: { list(): string[]; socket(): { state: string } } } = {}): ApiReply {
  const parts = path.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  try {
    for (let i = 0; i < parts.length; i++) parts[i] = decodeURIComponent(parts[i]);
  } catch {
    return error(400, 'that address is not valid');
  }

  if (parts.length === 0) {
    return {
      status: 200,
      body: {
        name: 'Crypto Order Flow API',
        version: VERSION,
        endpoints: {
          '/api/health': 'what is loaded and when it last refreshed',
          '/api/flow/crypto': 'the board: sectors, every perpetual with its side, build-up, checks and levels',
          '/api/flow/crypto?side=bullish&minChecks=4&limit=10': 'filtered setups (also: buildUp, sector, fresh=true)',
          '/api/flow/crypto?format=text': 'a plain-text brief to paste into an AI chat',
          '/api/flow/crypto/{SYMBOL}': 'one perpetual in full, with 5-minute candles',
          '/api/market/crypto': 'the raw crypto market file the board is drawn from',
          '/api/titan/radar': 'the radar for Titán (schema titan.radar.v1)',
          '/api/titan/orderflow': 'order flow of the perpetuals open in the app, read-only (schema titan.orderflow.v1)',
        },
        parameters: {
          window: WINDOWS.map(w => w.id),
          universe: UNIVERSES.map(u => u.id),
          side: ['bullish', 'bearish', 'rangebound'],
          buildUp: Object.keys(BUILDUPS),
        },
      },
    };
  }

  if (parts[0] === 'health') {
    const { status } = radar.snapshot();
    return {
      status: 200,
      body: { ok: true, appId: APP_ID, version: VERSION, time: new Date().toISOString(), radar: status, orderflow: extra.hub ? { open: extra.hub.list(), socket: extra.hub.socket().state } : undefined },
    };
  }

  const market = parts[1];
  if ((parts[0] === 'market' || parts[0] === 'flow') && market !== 'crypto') {
    return error(404, 'use /crypto, e.g. /api/flow/crypto');
  }

  if (parts[0] === 'market') {
    const snap = radar.snapshot();
    // Status travels with the data, so it is part of the tag: a status change is never answered with 304.
    const etag = `"${snap.version}-${snap.status.loaded}-${snap.status.lastRefresh}"`;
    if (ifNoneMatch === etag) return { status: 304, body: null, etag };
    return { status: 200, body: { status: snap.status, data: snap.data }, etag };
  }

  if (parts[0] === 'flow') {
    const windowId = (query.get('window') ?? WINDOWS[0].id) as WindowId;
    if (!WINDOWS.some(w => w.id === windowId)) {
      return error(400, `window must be one of ${WINDOWS.map(w => w.id).join(', ')}`);
    }
    const universeParam = query.get('universe');
    if (universeParam && !UNIVERSES.some(u => u.id === universeParam)) {
      return error(400, `universe must be one of ${UNIVERSES.map(u => u.id).join(', ')}`);
    }
    const universe = universeDef(universeParam).id as UniverseId;
    const snap = radar.snapshot();
    if (!snap.data) return error(503, snap.status.message ?? 'still loading, try again shortly', { status: snap.status });
    const data = snap.data;
    const flow = buildFlow(data, windowId, { symbols: selectUniverse(data, universe) });
    const meta = { universe: universeDef(universe).label };
    const text = query.get('format') === 'text';

    if (parts[2]) {
      const symbol = parts[2].toUpperCase();
      const asset =
        flow.assets.find(a => a.symbol === symbol) ??
        buildFlow(data, windowId).assets.find(a => a.symbol === symbol);
      if (!asset) return error(404, `${symbol} is not on the crypto board`);
      return text
        ? { status: 200, body: assetText(asset, flow), text: true }
        : { status: 200, body: { ...meta, window: windowId, asOf: new Date(flow.asOf).toISOString(), ...assetJson(asset, true) } };
    }

    const filters: Filters = {};
    const side = query.get('side');
    if (side) {
      if (!['bullish', 'bearish', 'rangebound'].includes(side)) return error(400, 'side must be bullish, bearish or rangebound');
      filters.side = side as Side;
    }
    const minChecks = query.get('minChecks');
    if (minChecks != null) {
      const n = Number(minChecks);
      if (!Number.isInteger(n) || n < 0 || n > 5) return error(400, 'minChecks must be a whole number from 0 to 5');
      filters.minChecks = n;
    }
    const buildUp = query.get('buildUp');
    if (buildUp) {
      const codes = buildUp.split(',').map(s => s.trim().toUpperCase()) as BuildUpCode[];
      const bad = codes.filter(c => !(c in BUILDUPS));
      if (bad.length) return error(400, `unknown buildUp ${bad.join(', ')}; use ${Object.keys(BUILDUPS).join(', ')}`);
      filters.buildUp = codes;
    }
    if (query.get('sector')) filters.sector = query.get('sector')!;
    if (query.get('fresh') === 'true') filters.fresh = true;
    const limit = query.get('limit');
    if (limit != null) {
      const n = Number(limit);
      if (!Number.isInteger(n) || n < 1) return error(400, 'limit must be a whole number above 0');
      filters.limit = n;
    }
    if (text) return { status: 200, body: boardText(flow, meta, filters.limit ?? 10), text: true };
    return { status: 200, body: { ...boardJson(flow, meta, filters), stale: data.stale, pending: data.pending } };
  }

  return error(404, `no such endpoint: ${path}. See /api for the list.`);
}
