import type { AssetSeries, Candle, MarketData, MarketId, StrikeRow, TakerPoint } from '../data/types';
import { sectorLabel } from '../data/universe';
import { BAR, MIN } from '../data/time';

/**
 * The crypto order-flow model: every perpetual read over a window, sorted onto
 * a side (bullish, bearish or rangebound), given an OI build-up label, five
 * checks of conviction, support/resistance levels, and an OI entry zone.
 */
export type WindowId = '24h' | '4h' | '1h' | '15m';
export type Side = 'bullish' | 'bearish' | 'rangebound';
export type Dir = Exclude<Side, 'rangebound'>;

export interface WindowDef {
  id: WindowId;
  label: string;
  minutes: number;
  floor: number;
  confirm: WindowId;
  scope: string;
}

export const WINDOWS: WindowDef[] = [
  { id: '24h', label: '24h', minutes: 1440, floor: 1, confirm: '1h', scope: 'over the last 24 hours' },
  { id: '4h', label: '4h', minutes: 240, floor: 0.5, confirm: '1h', scope: 'over the last 4 hours' },
  { id: '1h', label: '1h', minutes: 60, floor: 0.25, confirm: '15m', scope: 'over the last hour' },
];

const CHECK_ONLY: WindowDef[] = [
  { id: '15m', label: '15m', minutes: 15, floor: 0.12, confirm: '1h', scope: 'over the last 15 minutes' },
];

export const windowDef = (id: WindowId): WindowDef =>
  WINDOWS.find(w => w.id === id) ?? CHECK_ONLY.find(w => w.id === id) ?? WINDOWS[0];

export type BuildUpCode = 'LONG_BUILD' | 'SHORT_COVER' | 'SHORT_BUILD' | 'LONG_UNWIND' | 'NEUTRAL' | 'NO_DATA';

export interface BuildUp {
  code: BuildUpCode;
  label: string;
  /** true: new positions behind the move. false: positions closing. */
  fresh: boolean;
  dir: Dir | null;
}

export const BUILDUPS: Record<BuildUpCode, BuildUp> = {
  LONG_BUILD: { code: 'LONG_BUILD', label: 'Long build-up', fresh: true, dir: 'bullish' },
  SHORT_COVER: { code: 'SHORT_COVER', label: 'Short covering', fresh: false, dir: 'bullish' },
  SHORT_BUILD: { code: 'SHORT_BUILD', label: 'Short build-up', fresh: true, dir: 'bearish' },
  LONG_UNWIND: { code: 'LONG_UNWIND', label: 'Long unwinding', fresh: false, dir: 'bearish' },
  NEUTRAL: { code: 'NEUTRAL', label: 'No change in participation', fresh: false, dir: null },
  NO_DATA: { code: 'NO_DATA', label: 'No open interest data', fresh: false, dir: null },
};

export type CheckId = 'fresh' | 'confirm' | 'flow' | 'market' | 'sector';

export interface Check {
  id: CheckId;
  label: string;
  pass: boolean | null;
  note: string;
}

export interface Level {
  price: number;
  weight: number;
  distancePct: number;
  kind: 'options' | 'volume';
}

export interface Zone {
  low: number;
  high: number;
  from: number;
  to: number;
}

export interface ProfileRow {
  price: number;
  left: number;
  right: number;
}

export interface Point {
  t: number;
  pct: number;
}

export interface FlowAsset {
  symbol: string;
  name: string;
  sector: string;
  sectorLabel: string;
  price: number;
  base: number;
  changePct: number;
  change15mPct: number | null;
  side: Side;
  points: Point[];
  buildUp: BuildUp;
  oiChangePct: number | null;
  takerBuyShare: number | null;
  funding: number | null;
  oiValue: number | null;
  callPutRatio: number | null;
  checks: Check[];
  checksHeld: number;
  checksCounted: number;
  strength: number;
  rank: number | null;
  support: Level | null;
  resistance: Level | null;
  zone: Zone | null;
  profile: ProfileRow[];
  candles: Candle[];
  isBenchmark: boolean;
}

export interface FlowSector {
  id: string;
  label: string;
  changePct: number;
  lean: Side | 'mixed';
  bullish: number;
  bearish: number;
  rangebound: number;
  symbols: string[];
}

export interface Flow {
  market: MarketId;
  window: WindowDef;
  asOf: number;
  start: number;
  end: number;
  source: string;
  live: boolean;
  note?: string;
  benchmark: FlowAsset | null;
  assets: FlowAsset[];
  bullish: FlowAsset[];
  bearish: FlowAsset[];
  rangebound: FlowAsset[];
  sectors: FlowSector[];
  featured: { bullish: FlowAsset[]; bearish: FlowAsset[] };
}

const CARDS_PER_SIDE = 3;
const MIX_MOVE = 0.5;
const MIX_CONVICTION = 0.25;
const MIX_CHECKS = 0.25;

const pctOf = (now: number, base: number) => (base > 0 ? ((now - base) / base) * 100 : 0);
const sign = (v: number, eps = 0): -1 | 0 | 1 => (v > eps ? 1 : v < -eps ? -1 : 0);

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function rankIn(list: number[], val: number): number {
  if (list.length <= 1) return 1;
  let below = 0;
  for (const x of list) if (x < val) below++;
  return below / (list.length - 1);
}

interface Slice {
  base: number;
  candles: Candle[];
  points: Point[];
}

function sliceWindow(series: AssetSeries, start: number, asOf: number): Slice | null {
  const all = series.candles;
  if (!all.length) return null;
  const i = all.findIndex(c => c.t >= start);
  if (i < 0) return null;
  const candles = all.slice(i).filter(c => c.t <= asOf);
  if (!candles.length) return null;
  const base = i > 0 ? all[i - 1].c : candles[0].o;
  const points: Point[] = [{ t: candles[0].t, pct: 0 }];
  for (const c of candles) points.push({ t: c.t + BAR, pct: pctOf(c.c, base) });
  return { base, candles, points };
}

/** How far from the ends of the window the history may fall and still be used. */
const OI_SLACK = 3 * BAR;

/** OI % change over the window, or null when the history does not cover it. */
export function oiChange(series: AssetSeries, start: number, asOf: number): number | null {
  const oi = series.oi;
  if (!oi.length || oi[0].t > start + OI_SLACK || oi[oi.length - 1].t < asOf - OI_SLACK) return null;
  const a = oiAt(series, start);
  const b = oi[oi.length - 1].oi;
  return a && b ? pctOf(b, a) : null;
}

/** Share of aggressive volume that was buying, or null when under 80% of the periods are there. */
export function takerShare(series: AssetSeries, start: number, asOf: number, minutes: number): number | null {
  const [points, step]: [TakerPoint[], number] = minutes >= 1440 ? [series.taker15m, 15 * MIN] : [series.taker5m, 5 * MIN];
  const inside = points.filter(p => p.t >= start && p.t + step <= asOf);
  if (inside.length < Math.floor((minutes * MIN) / step) * 0.8) return null;
  let buy = 0;
  let total = 0;
  for (const p of inside) {
    buy += p.buy;
    total += p.buy + p.sell;
  }
  return total > 0 ? buy / total : null;
}

function oiAt(series: AssetSeries, t: number): number | null {
  const oi = series.oi;
  if (!oi?.length) return null;
  let best: number | null = null;
  for (const p of oi) {
    if (p.t <= t) best = p.oi;
    else break;
  }
  return best ?? oi[0].oi;
}

function buildUpOf(dir: -1 | 0 | 1, oiChangePct: number | null): BuildUp {
  if (oiChangePct == null) return BUILDUPS.NO_DATA;
  if (dir === 0 || Math.abs(oiChangePct) < 0.05) return BUILDUPS.NEUTRAL;
  if (dir > 0) return oiChangePct > 0 ? BUILDUPS.LONG_BUILD : BUILDUPS.SHORT_COVER;
  return oiChangePct > 0 ? BUILDUPS.SHORT_BUILD : BUILDUPS.LONG_UNWIND;
}

export function optionLevels(strikes: StrikeRow[], spot: number): { support: Level | null; resistance: Level | null } {
  let support: Level | null = null;
  let resistance: Level | null = null;
  for (const [k, call, put] of strikes) {
    if (k <= spot && put > 0 && (!support || put > support.weight)) support = { price: k, weight: put, distancePct: pctOf(k, spot), kind: 'options' };
    if (k >= spot && call > 0 && (!resistance || call > resistance.weight)) resistance = { price: k, weight: call, distancePct: pctOf(k, spot), kind: 'options' };
  }
  return { support, resistance };
}

const PROFILE_BINS = 36;

export function volumeProfile(candles: Candle[], bins = PROFILE_BINS): { lo: number; step: number; vol: number[] } | null {
  if (candles.length < 6) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of candles) {
    lo = Math.min(lo, c.l);
    hi = Math.max(hi, c.h);
  }
  if (!(hi > lo)) return null;
  const step = (hi - lo) / bins;
  const vol = new Array<number>(bins).fill(0);
  for (const c of candles) {
    const typical = (c.h + c.l + c.c) / 3;
    const b = Math.min(bins - 1, Math.max(0, Math.floor((typical - lo) / step)));
    vol[b] += c.v * typical;
  }
  return { lo, step, vol };
}

export function volumeLevels(candles: Candle[], spot: number): { support: Level | null; resistance: Level | null } {
  const vp = volumeProfile(candles);
  if (!vp) return { support: null, resistance: null };
  const ranges = candles.map(c => (c.h - c.l) / (c.c || 1)).filter(r => r > 0).sort((a, b) => a - b);
  const typicalRange = ranges.length ? ranges[Math.floor(ranges.length / 2)] : 0.002;
  const minGap = Math.max(spot * 0.003, spot * typicalRange * 3, vp.step);
  let support: Level | null = null;
  let resistance: Level | null = null;
  vp.vol.forEach((v, b) => {
    const mid = vp.lo + (b + 0.5) * vp.step;
    if (Math.abs(mid - spot) < minGap || v <= 0) return;
    const left = vp.vol[b - 1] ?? 0;
    const right = vp.vol[b + 1] ?? 0;
    if (v < left || v < right) return;
    if (mid < spot && (!support || v > support.weight)) support = { price: mid, weight: v, distancePct: pctOf(mid, spot), kind: 'volume' };
    if (mid > spot && (!resistance || v > resistance.weight)) resistance = { price: mid, weight: v, distancePct: pctOf(mid, spot), kind: 'volume' };
  });
  return { support, resistance };
}

function profileRows(series: AssetSeries, spot: number, lookback: Candle[]): ProfileRow[] {
  const strikes = series.options?.strikes;
  if (strikes?.length) {
    const sorted = [...strikes].sort((a, b) => a[0] - b[0]);
    const below = sorted.filter(r => r[0] <= spot).slice(-6);
    const above = sorted.filter(r => r[0] > spot).slice(0, 6);
    return [...below, ...above].map(([price, call, put]) => ({ price, left: put, right: call }));
  }
  const vp = volumeProfile(lookback, 12);
  if (!vp) return [];
  return vp.vol.map((v, b) => {
    const price = vp.lo + (b + 0.5) * vp.step;
    return { price, left: price <= spot ? v : 0, right: price > spot ? v : 0 };
  });
}

export function readZone(slice: Candle[], series: AssetSeries, dir: Dir): Zone | null {
  const span = 3;
  if (slice.length < span) return null;
  const want = dir === 'bullish' ? 1 : -1;
  let best: { score: number; zone: Zone } | null = null;
  for (let end = span - 1; end < slice.length; end++) {
    const first = slice[end - span + 1];
    const last = slice[end];
    if (sign(last.c - first.o) !== want) continue;
    let score: number;
    if (series.oi?.length) {
      const a = oiAt(series, first.t);
      const b = oiAt(series, last.t + BAR);
      if (a == null || b == null) continue;
      score = b - a;
    } else {
      score = 0;
      for (let i = end - span + 1; i <= end; i++) score += slice[i].v;
    }
    if (!(score > 0) || (best && score <= best.score)) continue;
    let low = Infinity;
    let high = -Infinity;
    for (let i = end - span + 1; i <= end; i++) {
      low = Math.min(low, slice[i].l);
      high = Math.max(high, slice[i].h);
    }
    best = { score, zone: { low, high, from: first.t, to: last.t + BAR } };
  }
  return best?.zone ?? null;
}

const fmtPct = (v: number | null | undefined, d = 2) =>
  v == null || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;

interface Raw {
  series: AssetSeries;
  slice: Slice;
  changePct: number;
  change15mPct: number | null;
  side: Side;
  confirmPct: number | null;
  oiChangePct: number | null;
  takerBuyShare: number | null;
  buildUp: BuildUp;
}

export function buildFlow(data: MarketData, windowId: WindowId, opts: { symbols?: ReadonlySet<string> } = {}): Flow {
  const win = windowDef(windowId);
  const start = data.asOf - win.minutes * MIN;
  const confirmWin = windowDef(win.confirm);
  const confirmStart = data.asOf - confirmWin.minutes * MIN;
  const shortWin = windowDef('15m');
  const shortStart = data.asOf - shortWin.minutes * MIN;
  const raws: Raw[] = [];

  for (const series of data.assets) {
    if (opts.symbols && !opts.symbols.has(series.symbol) && series.symbol !== data.benchmark) continue;
    const slice = sliceWindow(series, start, data.asOf);
    if (!slice) continue;
    const last = slice.candles[slice.candles.length - 1];
    const changePct = pctOf(last.c, slice.base);
    const side: Side = Math.abs(changePct) >= win.floor ? (changePct > 0 ? 'bullish' : 'bearish') : 'rangebound';
    const cSlice = sliceWindow(series, confirmStart, data.asOf);
    const confirmPct = cSlice ? pctOf(last.c, cSlice.base) : null;
    const shortSlice = win.id === '15m' ? slice : confirmWin.id === '15m' ? cSlice : sliceWindow(series, shortStart, data.asOf);
    const change15mPct = shortSlice ? pctOf(last.c, shortSlice.base) : null;
    const oiChangePct = oiChange(series, start, data.asOf);
    const takerBuyShare = takerShare(series, start, data.asOf, win.minutes);
    const buildUp = buildUpOf(sign(changePct), oiChangePct);
    raws.push({ series, slice, changePct, change15mPct, side, confirmPct, oiChangePct, takerBuyShare, buildUp });
  }

  const bySector = new Map<string, Raw[]>();
  for (const r of raws) {
    const list = bySector.get(r.series.sector) ?? [];
    list.push(r);
    bySector.set(r.series.sector, list);
  }
  const sectors: FlowSector[] = [...bySector.entries()]
    .map(([id, list]) => {
      const changePct = median(list.map(r => r.changePct));
      const counts = { bullish: 0, bearish: 0, rangebound: 0 };
      for (const r of list) counts[r.side]++;
      const lean: FlowSector['lean'] =
        Math.abs(changePct) >= win.floor / 2
          ? changePct > 0
            ? 'bullish'
            : 'bearish'
          : list.length > 1 && counts.bullish && counts.bearish
            ? 'mixed'
            : 'rangebound';
      return { id, label: sectorLabel(id), changePct, lean, ...counts, symbols: list.map(r => r.series.symbol) };
    })
    .sort((a, b) => b.changePct - a.changePct);

  const sectorOf = new Map(sectors.map(s => [s.id, s]));
  const bench = raws.find(r => r.series.symbol === data.benchmark) ?? null;

  const assets: FlowAsset[] = raws.map(r => {
    const { series, slice } = r;
    const last = slice.candles[slice.candles.length - 1];
    const spot = last.c;
    const isBenchmark = series.symbol === data.benchmark;
    const dir: Dir = r.side === 'rangebound' ? (r.changePct >= 0 ? 'bullish' : 'bearish') : r.side;
    const sector = sectorOf.get(series.sector);
    const sectorUsable = sector && sector.symbols.length >= 3;
    const cp = cpRatio(series);
    const checks: Check[] = [
      {
        id: 'fresh',
        label: 'New positions opened with the move',
        pass: r.oiChangePct == null ? null : r.buildUp.fresh && r.buildUp.dir === dir,
        note: r.oiChangePct == null ? 'no open interest data for this window' : `open interest ${fmtPct(r.oiChangePct)} with price ${fmtPct(r.changePct)}`,
      },
      {
        id: 'confirm',
        label: `The last ${confirmWin.label === '1h' ? 'hour' : confirmWin.label === '15m' ? '15 minutes' : confirmWin.label} agrees`,
        pass: r.confirmPct == null ? null : sign(r.confirmPct, 1e-6) !== 0 && (r.confirmPct > 0) === (dir === 'bullish'),
        note: r.confirmPct == null ? 'not enough bars yet' : `${fmtPct(r.confirmPct)} ${confirmWin.scope}`,
      },
      {
        id: 'flow',
        label: dir === 'bullish' ? 'Aggressive buyers lead' : 'Aggressive sellers lead',
        pass: r.takerBuyShare == null ? null : dir === 'bullish' ? r.takerBuyShare > 0.5 : r.takerBuyShare < 0.5,
        note: r.takerBuyShare == null ? 'not enough taker volume data for this window' : `${(r.takerBuyShare * 100).toFixed(1)}% of volume was market buys`,
      },
      {
        id: 'market',
        label: `${data.benchmark} moves the same way`,
        pass: isBenchmark || !bench ? null : sign(bench.changePct, 1e-6) !== 0 && (bench.changePct > 0) === (dir === 'bullish'),
        note: isBenchmark ? 'this is the benchmark' : !bench ? `${data.benchmark} is not on the board` : `${data.benchmark} ${fmtPct(bench.changePct)} ${win.scope}`,
      },
      {
        id: 'sector',
        label: 'The sector agrees',
        pass: !sectorUsable ? null : sector!.lean === dir,
        note: !sectorUsable ? 'too few names in the sector to say' : `${sector!.label} median ${fmtPct(sector!.changePct)}`,
      },
    ];

    const counted = checks.filter(c => c.pass != null);
    const held = counted.filter(c => c.pass).length;
    const lookback = series.candles.filter(c => c.t > data.asOf - 2 * 1440 * MIN);
    const levels = series.options?.strikes?.length ? optionLevels(series.options.strikes, spot) : volumeLevels(lookback, spot);
    const zone = r.side === 'rangebound' ? null : readZone(slice.candles, series, r.side);

    return {
      symbol: series.symbol,
      name: series.name,
      sector: series.sector,
      sectorLabel: sector?.label ?? sectorLabel(series.sector),
      price: spot,
      base: slice.base,
      changePct: r.changePct,
      change15mPct: r.change15mPct,
      side: r.side,
      points: slice.points,
      buildUp: r.buildUp,
      oiChangePct: r.oiChangePct,
      takerBuyShare: r.takerBuyShare,
      funding: series.funding ?? null,
      oiValue: series.oiUsd ?? null,
      callPutRatio: cp,
      checks,
      checksHeld: held,
      checksCounted: counted.length,
      strength: 0,
      rank: null,
      support: levels.support,
      resistance: levels.resistance,
      zone,
      profile: profileRows(series, spot, lookback),
      candles: slice.candles,
      isBenchmark,
    };
  });

  for (const side of ['bullish', 'bearish'] as const) {
    const list = assets.filter(a => a.side === side);
    const moves = list.map(a => Math.abs(a.changePct));
    const convs = list.map(conviction);
    for (const a of list) {
      const held = a.checksCounted ? a.checksHeld / a.checksCounted : 0;
      a.strength = MIX_MOVE * rankIn(moves, Math.abs(a.changePct)) + MIX_CONVICTION * rankIn(convs, conviction(a)) + MIX_CHECKS * held;
    }
    list.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).forEach((a, i) => {
      a.rank = i + 1;
    });
  }

  const sideList = (side: Side) => assets.filter(a => a.side === side).sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  const bullish = sideList('bullish');
  const bearish = sideList('bearish');
  const rangebound = sideList('rangebound');
  const pick = (list: FlowAsset[]) => [...list].filter(a => !a.isBenchmark).sort((a, b) => b.strength - a.strength).slice(0, CARDS_PER_SIDE);

  return {
    market: data.market,
    window: win,
    asOf: data.asOf,
    start,
    end: data.asOf,
    source: data.source,
    live: data.live,
    note: data.note,
    benchmark: assets.find(a => a.isBenchmark) ?? null,
    assets,
    bullish,
    bearish,
    rangebound,
    sectors,
    featured: { bullish: pick(bullish), bearish: pick(bearish) },
  };
}

function cpRatio(series: AssetSeries): number | null {
  const o = series.options;
  if (!o || o.callVol == null || o.putVol == null || !(o.putVol > 0)) return null;
  return o.callVol / o.putVol;
}

function conviction(a: FlowAsset): number {
  if (a.oiChangePct != null) return a.buildUp.fresh ? Math.max(a.oiChangePct, 0) : Math.abs(a.oiChangePct) / 2;
  return 0;
}
