import type { FpBar, FpCell, ProfileLevel, TradeProfile } from '../data/flowTypes';

/** Trades held column by column, oldest first. side: 1 = aggressor bought, 0 = aggressor sold. */
export interface TradeRows {
  ts: ArrayLike<number>;
  px: ArrayLike<number>;
  q: ArrayLike<number>;
  side: ArrayLike<number>;
  length: number;
}

export interface HoleSpan {
  fromT: number;
  toT: number;
}

export interface BarOptions {
  tf: number;
  tickSize: number;
  groupTicks: number;
  ratio: number;
  holes: HoleSpan[];
  now: number;
  /** Time of the oldest trade that was recovered; a bar that starts before it is partial. */
  coverFrom: number;
}

/** Number of decimals needed to print a price step. */
export function decimalsOf(step: number): number {
  let d = 0;
  while (d < 12 && Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) > 1e-9 * Math.max(1, step * 10 ** d)) d++;
  return d;
}

/** Share of the biggest cell side below which a level cannot be flagged as an imbalance. */
export const IMBALANCE_FLOOR = 0.1;

const snap = (ticks: number, group: number) => Math.floor(ticks / group) * group;

/** Price of a grouped level, rounded so it prints cleanly. */
export function levelPrice(level: number, tickSize: number): number {
  return Number((level * tickSize).toFixed(decimalsOf(tickSize) + 2));
}

export const levelOf = (px: number, tickSize: number, groupTicks: number) => snap(Math.round(px / tickSize), groupTicks);

/** First index whose time is >= t. */
export function lowerBound(ts: ArrayLike<number>, length: number, t: number): number {
  let lo = 0;
  let hi = length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ts[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

interface Acc {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  buy: number;
  sell: number;
  trades: number;
  cells: Map<number, { b: number; s: number }>;
}

/** Diagonal imbalance: buying at a level against selling one level below, and selling against buying one level above. */
export function markImbalance(levels: number[], at: (level: number) => { b: number; s: number } | undefined, group: number, ratio: number, floor = 0) {
  const out = new Map<number, { ib: boolean; is: boolean }>();
  const lo = levels[0];
  const hi = levels[levels.length - 1];
  for (const lv of levels) {
    const here = at(lv)!;
    // The edge levels have no neighbour to compare with.
    const below = lv > lo ? (at(lv - group)?.s ?? 0) : null;
    const above = lv < hi ? (at(lv + group)?.b ?? 0) : null;
    out.set(lv, {
      ib: below != null && here.b > floor && here.b >= ratio * below,
      is: above != null && here.s > floor && here.s >= ratio * above,
    });
  }
  return out;
}

function finish(a: Acc, o: BarOptions, prevCvd: number): FpBar {
  const levels = [...a.cells.keys()].sort((x, y) => x - y);
  // A ratio between two crumbs says nothing: the larger side must be at least a tenth of the bar's biggest cell side.
  let biggest = 0;
  for (const c of a.cells.values()) biggest = Math.max(biggest, c.b, c.s);
  const marks = markImbalance(levels, lv => a.cells.get(lv), o.groupTicks, o.ratio, biggest * IMBALANCE_FLOOR);
  let pocLevel = levels[0];
  let best = -1;
  const cells: FpCell[] = levels.map(lv => {
    const c = a.cells.get(lv)!;
    const total = c.b + c.s;
    if (total > best) {
      best = total;
      pocLevel = lv;
    }
    const m = marks.get(lv)!;
    return { p: levelPrice(lv, o.tickSize), buy: c.b, sell: c.s, ib: m.ib, is: m.is };
  });
  const end = a.t + o.tf;
  const gap = a.t < o.coverFrom || o.holes.some(h => h.fromT < end && h.toT >= a.t);
  return {
    t: a.t,
    o: a.o,
    h: a.h,
    l: a.l,
    c: a.c,
    buy: a.buy,
    sell: a.sell,
    delta: a.buy - a.sell,
    vol: a.buy + a.sell,
    trades: a.trades,
    poc: levelPrice(pocLevel, o.tickSize),
    cvd: prevCvd + (a.buy - a.sell),
    cells,
    open: end > o.now,
    gap,
  };
}

/** Footprint bars from trades [i0, i1). Empty stretches of time produce no bar. */
export function buildBars(rows: TradeRows, i0: number, i1: number, o: BarOptions, startCvd = 0): FpBar[] {
  const bars: FpBar[] = [];
  let acc: Acc | null = null;
  let cvd = startCvd;
  for (let i = i0; i < i1; i++) {
    const t = Math.floor(rows.ts[i] / o.tf) * o.tf;
    if (!acc || acc.t !== t) {
      if (acc) {
        const bar = finish(acc, o, cvd);
        cvd = bar.cvd;
        bars.push(bar);
      }
      acc = { t, o: rows.px[i], h: rows.px[i], l: rows.px[i], c: rows.px[i], buy: 0, sell: 0, trades: 0, cells: new Map() };
    }
    const px = rows.px[i];
    const q = rows.q[i];
    if (px > acc.h) acc.h = px;
    if (px < acc.l) acc.l = px;
    acc.c = px;
    acc.trades++;
    const lv = levelOf(px, o.tickSize, o.groupTicks);
    let cell = acc.cells.get(lv);
    if (!cell) acc.cells.set(lv, (cell = { b: 0, s: 0 }));
    if (rows.side[i] === 1) {
      cell.b += q;
      acc.buy += q;
    } else {
      cell.s += q;
      acc.sell += q;
    }
  }
  if (acc) bars.push(finish(acc, o, cvd));
  return bars;
}

/** Volume by price over trades [i0, i1), with the point of control and a 70 % value area. */
export function buildProfile(rows: TradeRows, i0: number, i1: number, tickSize: number, groupTicks: number, share = 0.7): TradeProfile | null {
  if (i1 <= i0) return null;
  const map = new Map<number, { b: number; s: number }>();
  let vol = 0;
  for (let i = i0; i < i1; i++) {
    const lv = levelOf(rows.px[i], tickSize, groupTicks);
    let c = map.get(lv);
    if (!c) map.set(lv, (c = { b: 0, s: 0 }));
    if (rows.side[i] === 1) c.b += rows.q[i];
    else c.s += rows.q[i];
    vol += rows.q[i];
  }
  const keys = [...map.keys()].sort((a, b) => a - b);
  const levels: ProfileLevel[] = keys.map(k => ({ p: levelPrice(k, tickSize), buy: map.get(k)!.b, sell: map.get(k)!.s }));
  const total = (i: number) => levels[i].buy + levels[i].sell;
  let poc = 0;
  for (let i = 1; i < levels.length; i++) if (total(i) > total(poc)) poc = i;
  // Value area: from the POC, add the larger of the next two levels on either side until the share is covered.
  let lo = poc;
  let hi = poc;
  let got = total(poc);
  const sum = (idx: number[]) => idx.reduce((x, i) => x + total(i), 0);
  while (got < vol * share && (lo > 0 || hi < levels.length - 1)) {
    const upIdx = [hi + 1, hi + 2].filter(i => i < levels.length);
    const dnIdx = [lo - 1, lo - 2].filter(i => i >= 0);
    const up = sum(upIdx);
    const dn = sum(dnIdx);
    if (upIdx.length && (up >= dn || !dnIdx.length)) {
      hi = upIdx[upIdx.length - 1];
      got += up;
    } else {
      lo = dnIdx[dnIdx.length - 1];
      got += dn;
    }
  }
  return {
    levels,
    poc: levels[poc].p,
    vah: levels[hi].p,
    val: levels[lo].p,
    vol,
    from: rows.ts[i0],
    to: rows.ts[i1 - 1],
  };
}
