import { buildFlow, WINDOWS } from '../src/model/flow';
import { boardJson } from '../src/model/report';
import { selectUniverse } from '../src/model/universe';
import type { ApiReply } from './api';
import type { FlowHub } from './flow/hub';
import type { Radar } from './radar';

export const RADAR_SCHEMA = 'titan.radar.v1';
export const ORDERFLOW_SCHEMA = 'titan.orderflow.v1';

const NOTE_RADAR = 'Lectura de contexto del mercado. No es una señal de entrada ni una recomendación.';
const NOTE_FLOW = 'Lectura de order flow para contexto. Un desequilibrio no es una señal de entrada. Con available=false no hay datos: nadie ha abierto ese perpetuo en la app.';

const round = (v: number | null | undefined, d = 4) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(d));

/** The radar as Titán reads it: the 24 h board with its own schema tag and the state of the data. */
export function titanRadar(radar: Radar, now: number): ApiReply {
  const snap = radar.snapshot();
  if (!snap.data) {
    return { status: 200, body: { schema: RADAR_SCHEMA, generatedAt: new Date(now).toISOString(), available: false, estado: snap.status, notas: [NOTE_RADAR] } };
  }
  const window = WINDOWS[0];
  const flow = buildFlow(snap.data, window.id, { symbols: selectUniverse(snap.data, 'top40') });
  const board = boardJson(flow, { universe: 'top40' });
  return {
    status: 200,
    body: {
      schema: RADAR_SCHEMA,
      generatedAt: new Date(now).toISOString(),
      available: true,
      stale: snap.data.stale,
      pending: snap.data.pending,
      estado: snap.status,
      ...board,
      notas: [NOTE_RADAR],
    },
  };
}

/**
 * The order flow of the perpetuals someone has open in the app. Read-only: it never opens a perpetual and
 * never starts a download, so asking for it costs OKX nothing.
 */
export function titanOrderflow(hub: FlowHub, query: URLSearchParams, now: number): ApiReply {
  const wanted = query.get('symbol')?.toUpperCase();
  const sock = hub.socket();
  const sessions = hub
    .list()
    .filter(sym => !wanted || sym === wanted)
    .map(sym => hub.peek(sym)!)
    .map(s => {
      const view = s.view({ tf: 300_000, group: 'auto', bars: 12, ratio: 3 }, sock.state, sock.lastMessageAt);
      const closed = [...view.bars].reverse().find(b => !b.open) ?? null;
      const imb = (b: typeof closed) => (b ? { buy: b.cells.filter(c => c.ib).length, sell: b.cells.filter(c => c.is).length } : null);
      return {
        symbol: s.symbol,
        instId: s.inst.instId,
        estado: {
          stale: view.status.stale,
          socket: view.status.socket,
          trades: view.status.trades,
          desde: view.status.from ? new Date(view.status.from).toISOString() : null,
          hasta: view.status.to ? new Date(view.status.to).toISOString() : null,
          cobertura: round(view.status.coverage, 5),
          huecos: view.status.holes.length,
          recuperando: view.status.recovery.running,
        },
        ultimaVela5m: closed && {
          openTs: closed.t,
          delta: round(closed.delta, 6),
          volumen: round(closed.vol, 6),
          cvd: round(closed.cvd, 6),
          poc: closed.poc,
          desequilibriosDiagonales: imb(closed),
          incompleta: closed.gap,
        },
        perfil: view.profile && { poc: view.profile.poc, vah: view.profile.vah, val: view.profile.val, desde: new Date(view.profile.from).toISOString() },
        libro: view.book && view.book.state === 'live' ? { desequilibrio: round(view.book.imbalance, 4), spread: view.book.spread, mid: view.book.mid } : null,
        agrupacionPrecio: view.group,
      };
    });
  return {
    status: 200,
    body: { schema: ORDERFLOW_SCHEMA, generatedAt: new Date(now).toISOString(), available: sessions.length > 0, sessions, notas: [NOTE_FLOW] },
  };
}

