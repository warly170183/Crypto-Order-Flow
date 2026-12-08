import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrderBook } from '../server/flow/book';

const inst = { instId: 'X-USDT-SWAP', ctVal: 0.1, ctMult: 1, tickSz: 0.5 };
const snap = { bids: [['100', '10', '0', '1'], ['99.5', '20', '0', '1']], asks: [['100.5', '5', '0', '1'], ['101', '15', '0', '1']], seqId: 10, prevSeqId: -1 };

test('snapshot builds the book in base currency', () => {
  const b = new OrderBook(inst);
  assert.equal(b.apply('snapshot', snap, 1), 'ok');
  const v = b.view();
  assert.equal(v.state, 'live');
  assert.equal(v.bids[0].p, 100);
  assert.equal(v.bids[0].q, 1); // 10 contracts x 0.1
  assert.equal(v.asks[1].cum, 2); // (5 + 15) x 0.1
  assert.equal(v.spread, 0.5);
  assert.equal(v.mid, 100.25);
});

test('updates in sequence apply; size 0 deletes a level', () => {
  const b = new OrderBook(inst);
  b.apply('snapshot', snap, 1);
  assert.equal(b.apply('update', { bids: [['100', '0', '0', '0'], ['99', '4', '0', '1']], asks: [], seqId: 11, prevSeqId: 10 }, 2), 'ok');
  const v = b.view();
  assert.deepEqual(v.bids.map(l => l.p), [99.5, 99]);
});

test('a break in the sequence asks for a new snapshot and hides the book', () => {
  const b = new OrderBook(inst);
  b.apply('snapshot', snap, 1);
  assert.equal(b.apply('update', { bids: [], asks: [['100.5', '1', '0', '1']], seqId: 13, prevSeqId: 12 }, 2), 'resync');
  assert.equal(b.view().state, 'resync');
  assert.equal(b.view().bids.length, 0);
});

test('heartbeat keeps the book; reset after maintenance is accepted', () => {
  const b = new OrderBook(inst);
  b.apply('snapshot', snap, 1);
  assert.equal(b.apply('update', { bids: [], asks: [], seqId: 10, prevSeqId: 10 }, 5), 'ok');
  assert.equal(b.view().updatedAt, 5);
  assert.equal(b.apply('update', { bids: [['99', '1', '0', '1']], asks: [], seqId: 2, prevSeqId: 50 }, 6), 'ok');
  assert.equal(b.apply('update', { bids: [], asks: [], seqId: 3, prevSeqId: 2 }, 7), 'ok');
});

test('a crossed book is treated as broken', () => {
  const b = new OrderBook(inst);
  b.apply('snapshot', snap, 1);
  assert.equal(b.apply('update', { bids: [['101', '1', '0', '1']], asks: [], seqId: 11, prevSeqId: 10 }, 2), 'resync');
});

test('an update before any snapshot asks for one', () => {
  const b = new OrderBook(inst);
  assert.equal(b.apply('update', { bids: [], asks: [], seqId: 2, prevSeqId: 1 }, 1), 'resync');
});
