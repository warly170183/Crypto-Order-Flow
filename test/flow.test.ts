import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FlowHub } from '../server/flow/hub';
import { fakeOkx, until, wait } from './helpers/fakeOkx';

test('recovery pulls history, joins the live stream without repeats, and ends when history runs out', async () => {
  const fake = await fakeOkx(1000);
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls });
  try {
    const s = await hub.open('TEST', 'TEST-USDT-SWAP');
    s.startRecovery(1);
    await until(() => s.recovery.done);
    s.book.flush();
    assert.equal(s.book.length, 1000);
    assert.equal(s.book.holes.length, 0);
    assert.equal(s.book.coverage(), 1);
    // contract size 0.01 applied
    assert.ok(Math.abs(s.book.q[0] - 0.01 * (1 + (0 % 3))) < 1e-12);
    // live trades append without repeats, even when they overlap history
    fake.add(5, true);
    await until(() => s.book.length === 1005);
    assert.equal(s.book.holes.length, 0);
  } finally {
    hub.stopAll();
    await fake.close();
  }
});

test('a dropped connection leaves a hole that history then fills', async () => {
  const fake = await fakeOkx(50);
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls });
  try {
    const s = await hub.open('TEST', 'TEST-USDT-SWAP');
    s.startRecovery(1);
    await until(() => s.recovery.done);
    fake.add(3, true);
    await until(() => s.book.length === 53);
    fake.dropTradeClients();
    fake.add(40, false); // missed while the socket is down
    await wait(1300); // the first retry comes after one second
    fake.add(2, true);
    await until(() => s.book.length === 95, 10_000);
    assert.equal(s.book.holes.length, 0);
    assert.equal(s.book.coverage(), 1);
  } finally {
    hub.stopAll();
    await fake.close();
  }
});

test('the order book follows updates and asks for a new snapshot after a broken sequence', async () => {
  const fake = await fakeOkx(10);
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls });
  try {
    const s = await hub.open('TEST', 'TEST-USDT-SWAP');
    await until(() => s.ob.state === 'live');
    const seq = fake.bookSeq;
    fake.sendBooks({ arg: { channel: 'books', instId: 'TEST-USDT-SWAP' }, action: 'update', data: [{ bids: [['99.9', '5', '0', '1']], asks: [], seqId: seq + 1, prevSeqId: seq }] });
    await until(() => s.ob.view().bids.length === 2);
    const before = fake.log.filter(l => l === 'subscribe:books').length;
    fake.sendBooks({ arg: { channel: 'books', instId: 'TEST-USDT-SWAP' }, action: 'update', data: [{ bids: [], asks: [], seqId: seq + 9, prevSeqId: seq + 8 }] });
    await until(() => fake.log.filter(l => l === 'subscribe:books').length > before);
    await until(() => s.ob.state === 'live');
    assert.equal(s.ob.view().bids.length, 1); // back to the fresh snapshot
  } finally {
    hub.stopAll();
    await fake.close();
  }
});

test('at most three perpetuals are held; the least used is closed', async () => {
  const fake = await fakeOkx(5);
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls, max: 2 });
  try {
    await hub.open('A', 'TEST-USDT-SWAP');
    await wait(5);
    await hub.open('B', 'TEST-USDT-SWAP');
    await hub.open('C', 'TEST-USDT-SWAP');
    assert.equal(hub.list().length, 2);
    assert.ok(!hub.list().includes('A'));
  } finally {
    hub.stopAll();
    await fake.close();
  }
});

test('view: bars, delta and the state of the data', async () => {
  const fake = await fakeOkx(300, { spacingMs: 2000 });
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls });
  try {
    const s = await hub.open('TEST', 'TEST-USDT-SWAP');
    s.startRecovery(1);
    await until(() => s.recovery.done);
    await until(() => hub.socket().state === 'open');
    const sock = hub.socket();
    const v = s.view({ tf: 60_000, group: 'auto', bars: 40, ratio: 3 }, sock.state, sock.lastMessageAt);
    assert.ok(v.bars.length >= 9 && v.bars.length <= 12);
    const total = v.bars.reduce((x, b) => x + b.vol, 0);
    assert.ok(Math.abs(total - s.book.q.reduce((x, q) => x + q, 0)) < 1e-9);
    assert.equal(v.bars[v.bars.length - 1].cvd, v.bars.reduce((x, b) => x + b.delta, 0));
    assert.equal(v.status.stale, false);
    assert.ok(v.profile && v.profile.vol > 0);
    assert.equal(v.book?.state, 'live');
    // changing the grouping changes the cells, not the volume
    const w = s.view({ tf: 60_000, group: 5, bars: 40, ratio: 3 }, sock.state, sock.lastMessageAt);
    assert.ok(w.bars[0].cells.length <= v.bars[0].cells.length);
    assert.ok(Math.abs(w.bars.reduce((x, b) => x + b.vol, 0) - total) < 1e-9);
  } finally {
    hub.stopAll();
    await fake.close();
  }
});
