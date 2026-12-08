import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TradeBook, type Trade } from '../server/flow/tradebook';

const T = (id: number, t = id * 10, side: 0 | 1 = 1): Trade => ({ id, t, px: 100, q: 1, side });

test('live trades append and repeats are ignored', () => {
  const b = new TradeBook();
  assert.ok(b.addLive(T(1)));
  assert.ok(b.addLive(T(2)));
  assert.ok(!b.addLive(T(2)));
  assert.equal(b.length, 2);
  assert.equal(b.holes.length, 0);
});

test('a jump in ids is a hole', () => {
  const b = new TradeBook();
  b.addLive(T(1));
  b.addLive(T(5));
  assert.equal(b.holes.length, 1);
  assert.deepEqual([b.holes[0].afterId, b.holes[0].beforeId, b.holes[0].missing], [1, 5, 3]);
  assert.ok(b.coverage() < 1);
});

test('history joins in front, drops repeats and closes a hole', () => {
  const b = new TradeBook();
  b.addLive(T(10));
  b.addLive(T(11));
  b.addHistory([T(11), T(10), T(9), T(8)]);
  b.flush();
  assert.deepEqual(b.ids, [8, 9, 10, 11]);
  assert.equal(b.holes.length, 0);
  // fill a hole in the middle
  const c = new TradeBook();
  c.addLive(T(1));
  c.addLive(T(4));
  assert.equal(c.holes.length, 1);
  c.addHistory([T(3), T(2)]);
  c.flush();
  assert.deepEqual(c.ids, [1, 2, 3, 4]);
  assert.equal(c.holes.length, 0);
  assert.equal(c.coverage(), 1);
});

test('a late live trade is placed in order', () => {
  const b = new TradeBook();
  b.addLive(T(1));
  b.addLive(T(3));
  assert.ok(b.addLive(T(2)));
  assert.deepEqual(b.ids, [1, 2, 3]);
  assert.equal(b.holes.length, 0);
});

test('trimBefore keeps memory bounded', () => {
  const b = new TradeBook();
  for (let i = 1; i <= 10; i++) b.addLive(T(i));
  b.trimBefore(55);
  assert.equal(b.firstId, 6);
});
