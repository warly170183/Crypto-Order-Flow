import type { Candle, OIPoint, TakerPoint } from '../../src/data/types';
import { BAR } from '../../src/data/time';
import type { OkxClient } from './http';

/** [ts, o, h, l, c, vol(contracts), volCcy(base), volCcyQuote, confirm]. The forming bar (confirm 0) is dropped. */
export function parseCandles(rows: string[][]): Candle[] {
  return rows
    .filter(k => k[8] === '1')
    .map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[6] }))
    .sort((a, b) => a.t - b.t);
}

/** [ts, oi(contracts), oiCcy(base), oiUsd] */
export function parseOi(rows: string[][]): OIPoint[] {
  return rows.map(r => ({ t: +r[0], oi: +r[2] })).filter(p => Number.isFinite(p.oi) && p.oi > 0).sort((a, b) => a.t - b.t);
}

/** [ts, sellVol, buyVol] */
export function parseTaker(rows: string[][]): TakerPoint[] {
  return rows
    .map(r => ({ t: +r[0], sell: +r[1], buy: +r[2] }))
    .filter(p => p.buy + p.sell > 0)
    .sort((a, b) => a.t - b.t);
}

/** Joins a fresh tail onto what is held. Returns null if there would be a hole between them. */
export function mergeTail<T extends { t: number }>(old: T[], fresh: T[], keep: number, step: number): T[] | null {
  if (!fresh.length) return old;
  const first = fresh[0].t;
  const head = old.filter(x => x.t < first);
  if (head.length && first - head[head.length - 1].t > step) return null;
  return [...head, ...fresh].slice(-keep);
}

export const CANDLE_BARS = 48 * 12; // 48h: the 24h window plus a day for volume levels
export const OI_POINTS = 24 * 12 + 3;
export const TAKER_POINTS = 100;

/** Pages backwards until `wanted` rows are held or the venue runs out. */
async function paged(wanted: number, pageSize: number, page: (before: string, limit: number) => Promise<string[][]>) {
  const out: string[][] = [];
  let before = '';
  while (out.length < wanted) {
    const rows = await page(before, pageSize);
    if (!rows.length) break;
    out.push(...rows);
    before = rows[rows.length - 1][0];
    if (rows.length < pageSize) break;
  }
  return out;
}

export async function fetchCandles(okx: OkxClient, instId: string, wanted: number): Promise<Candle[]> {
  // One extra row: the newest one is still forming and gets dropped.
  const rows = await paged(wanted + 1, Math.min(300, wanted + 1), (after, limit) =>
    okx.get<string[]>('/market/candles', { instId, bar: '5m', limit, ...(after ? { after } : {}) }),
  );
  return parseCandles(rows).slice(-wanted);
}

export async function fetchOi(okx: OkxClient, instId: string, wanted: number): Promise<OIPoint[]> {
  const rows = await paged(wanted, Math.min(100, wanted), (end, limit) =>
    okx.get<string[]>('/rubik/stat/contracts/open-interest-history', { instId, period: '5m', limit, ...(end ? { end } : {}) }),
  );
  return parseOi(rows).slice(-wanted);
}

export async function fetchTaker(okx: OkxClient, instId: string, period: '5m' | '15m', limit: number): Promise<TakerPoint[]> {
  return parseTaker(await okx.get<string[]>('/rubik/stat/taker-volume-contract', { instId, period, limit }));
}

export async function fetchFunding(okx: OkxClient, instId: string): Promise<number | null> {
  const [row] = await okx.get<{ fundingRate: string }>('/public/funding-rate', { instId });
  const rate = row ? Number(row.fundingRate) : NaN;
  return Number.isFinite(rate) ? rate : null;
}

export const STEP = { bar: BAR, taker15m: 3 * BAR };
