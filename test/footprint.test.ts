import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBars, buildProfile, decimalsOf, levelOf, levelPrice, lowerBound, markImbalance, type TradeRows } from '../src/model/footprint';

function rows(list: Array<[number, number, number, 0 | 1]>): TradeRows {
  return { ts: list.map(r => r[0]), px: list.map(r => r[1]), q: list.map(r => r[2]), side: list.map(r => r[3]), length: list.length };
}
const base = { tf: 60_000, tickSize: 0.5, groupTicks: 1, ratio: 3, holes: [], now: 10 * 60_000, coverFrom: 0 };

test('decimals and grouping are exact', () => {
  assert.equal(decimalsOf(0.5), 1);
  assert.equal(decimalsOf(0.0001), 4);
  assert.equal(decimalsOf(1), 0);
  assert.equal(levelOf(100.26, 0.5, 1), 201); // 100.26 / 0.5 = 200.52 ticks, rounded to 201
  assert.equal(levelOf(100.26, 0.5, 4), 200); // grouped by 4 ticks
});

test('levelPrice prints clean prices', () => {
  assert.equal(levelPrice(201, 0.5), 100.5);
  assert.equal(levelPrice(3, 0.0001), 0.0003);
});

test('one bar: ohlc, buy/sell, delta, poc', () => {
  const r = rows([
    [60_000, 100, 2, 1],
    [61_000, 101, 1, 0],
    [62_000, 100, 3, 0],
    [63_000, 99.5, 1, 1],
  ]);
  const [b] = buildBars(r, 0, r.length, base);
  assert.deepEqual([b.o, b.h, b.l, b.c], [100, 101, 99.5, 99.5]);
  assert.equal(b.buy, 3);
  assert.equal(b.sell, 4);
  assert.equal(b.delta, -1);
  assert.equal(b.vol, 7);
  assert.equal(b.poc, 100);
  assert.equal(b.trades, 4);
  assert.equal(b.cells.length, 3);
});

test('cvd runs across bars', () => {
  const r = rows([[60_000, 100, 5, 1], [120_000, 100, 2, 0], [180_000, 100, 4, 1]]);
  const bars = buildBars(r, 0, 3, base);
  assert.deepEqual(bars.map(b => b.cvd), [5, 3, 7]);
  assert.equal(buildBars(r, 1, 3, base, 5)[1].cvd, 7);
});

test('a bar is open until its minute ends', () => {
  const r = rows([[60_000, 100, 1, 1]]);
  assert.equal(buildBars(r, 0, 1, { ...base, now: 90_000 })[0].open, true);
  assert.equal(buildBars(r, 0, 1, { ...base, now: 120_000 })[0].open, false);
});

test('diagonal imbalance 3:1, edges skipped', () => {
  // levels 1..3 (group 1). buy@2 = 9 vs sell@1 = 3 -> buy imbalance at 2.
  // sell@2 = 6 vs buy@3 = 2 -> sell imbalance at 2.
  const cells = new Map([[1, { b: 0, s: 3 }], [2, { b: 9, s: 6 }], [3, { b: 2, s: 0 }]]);
  const m = markImbalance([1, 2, 3], l => cells.get(l), 1, 3);
  assert.deepEqual(m.get(2), { ib: true, is: true });
  assert.deepEqual(m.get(1), { ib: false, is: false }); // lowest: no level below; sell@1 vs buy@2 = 3 vs 9 no
  assert.equal(m.get(3)!.is, false); // highest: nothing above
});

test('ratio is respected', () => {
  const cells = new Map([[1, { b: 0, s: 3 }], [2, { b: 8, s: 0 }]]);
  assert.equal(markImbalance([1, 2], l => cells.get(l), 1, 3).get(2)!.ib, false); // 8 < 3 x 3
  assert.equal(markImbalance([1, 2], l => cells.get(l), 1, 2).get(2)!.ib, true); // 8 >= 2 x 3
});

test('holes and partial starts mark the bar', () => {
  const r = rows([[60_000, 100, 1, 1], [120_000, 100, 1, 1]]);
  const bars = buildBars(r, 0, 2, { ...base, holes: [{ fromT: 70_000, toT: 100_000 }] });
  assert.deepEqual(bars.map(b => b.gap), [true, false]);
  const part = buildBars(r, 0, 2, { ...base, coverFrom: 90_000 });
  assert.deepEqual(part.map(b => b.gap), [true, false]);
});

test('profile: poc and value area cover 70%', () => {
  const list: Array<[number, number, number, 0 | 1]> = [];
  const vols = [1, 2, 10, 4, 1]; // prices 100..102 step 0.5
  vols.forEach((v, i) => list.push([1000 + i, 100 + i * 0.5, v, i % 2 === 0 ? 1 : 0]));
  const r = rows(list);
  const p = buildProfile(r, 0, r.length, 0.5, 1)!;
  assert.equal(p.poc, 101);
  assert.equal(p.vol, 18);
  const inVa = p.levels.filter(l => l.p >= p.val && l.p <= p.vah).reduce((s, l) => s + l.buy + l.sell, 0);
  assert.ok(inVa >= 18 * 0.7);
  assert.equal(buildProfile(r, 0, 0, 0.5, 1), null);
});

test('lowerBound finds the first index at or after a time', () => {
  const ts = [1, 3, 3, 7];
  assert.equal(lowerBound(ts, 4, 3), 1);
  assert.equal(lowerBound(ts, 4, 8), 4);
  assert.equal(lowerBound(ts, 4, 0), 0);
});

test('an imbalance between crumbs is not flagged', () => {
  const rows = (n: number) => ({ length: n } as never);
  void rows;
  const levels = [100, 101, 102];
  const data: Record<number, { b: number; s: number }> = { 100: { b: 0, s: 0.001 }, 101: { b: 0.01, s: 0 }, 102: { b: 50, s: 40 } };
  const loose = markImbalance(levels, l => data[l], 1, 3);
  const strict = markImbalance(levels, l => data[l], 1, 3, 5);
  assert.equal(loose.get(101)!.ib, true);
  assert.equal(strict.get(101)!.ib, false);
});
