import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCandles, parseOi, parseTaker, mergeTail } from '../server/okx/data';
import { okxClient } from '../server/okx/http';
import { pickUniverse } from '../src/data/pick';
import { localHost } from '../server/guard';

test('closed-candle filter drops the forming bar', () => {
  const rows = [
    ['600000', '1', '2', '0.5', '1.5', '10', '7', '9', '0'],
    ['300000', '1', '2', '0.5', '1.5', '10', '7', '9', '1'],
  ];
  const c = parseCandles(rows);
  assert.equal(c.length, 1);
  assert.equal(c[0].t, 300000);
  assert.equal(c[0].v, 7);
});

test('taker rows are [ts, sell, buy]', () => {
  assert.deepEqual(parseTaker([['1', '30', '70']]), [{ t: 1, sell: 30, buy: 70 }]);
  assert.equal(parseTaker([['1', '0', '0']]).length, 0);
});

test('oi uses the base-currency column', () => {
  assert.deepEqual(parseOi([['1', '5', '2', '9']]), [{ t: 1, oi: 2 }]);
});

test('mergeTail joins, replaces overlap and refuses holes', () => {
  const old = [{ t: 0 }, { t: 300 }, { t: 600 }];
  assert.deepEqual(mergeTail(old, [{ t: 600 }, { t: 900 }], 10, 300)?.map(x => x.t), [0, 300, 600, 900]);
  assert.equal(mergeTail(old, [{ t: 1500 }], 10, 300), null);
});

test('pickUniverse puts BTC and ETH first and drops unknown instruments', () => {
  const rows = [
    { instId: 'SOL-USDT-SWAP', turnover: 9e9 },
    { instId: 'ETH-USDT-SWAP', turnover: 1 },
    { instId: 'BTC-USDT-SWAP', turnover: 2 },
    { instId: 'BTC-USD-SWAP', turnover: 9e12 },
    { instId: 'NOPE-USDT-SWAP', turnover: 9e12 },
  ];
  const p = pickUniverse(rows, 10).map(x => x.symbol);
  assert.deepEqual(p.slice(0, 2), ['BTC', 'ETH']);
  assert.ok(!p.includes('NOPE'));
});

test('host filter accepts only this machine', () => {
  assert.ok(localHost('127.0.0.1:4350', 4350));
  assert.ok(localHost('localhost:4350', 4350));
  assert.ok(!localHost('evil.com:4350', 4350));
  assert.ok(!localHost('127.0.0.1:4351', 4350));
  assert.ok(!localHost(undefined, 4350));
});

function res(status: number, body: unknown) {
  return { status, ok: status < 400, json: async () => body } as Response;
}

test('client waits between calls of one route', async () => {
  let t = 0;
  const waits: number[] = [];
  const okx = okxClient({
    fetch: async () => res(200, { code: '0', data: [1] }),
    now: () => t,
    sleep: async ms => { waits.push(ms); t += ms; },
  });
  for (let i = 0; i < 3; i++) await okx.get('/market/tickers');
  assert.ok(waits.length >= 1 && waits.every(w => w > 0));
});

test('client backs off on 429 and counts it', async () => {
  let calls = 0;
  const okx = okxClient({
    fetch: async () => (++calls === 1 ? res(429, null) : res(200, { code: '0', data: ['ok'] })),
    now: () => 0,
    sleep: async () => {},
  });
  assert.deepEqual(await okx.get('/market/candles', { instId: 'X' }), ['ok']);
  assert.equal(okx.stats.rateLimited, 1);
});

test('client gives up after three failures', async () => {
  const okx = okxClient({ fetch: async () => res(500, {}), now: () => 0, sleep: async () => {} });
  await assert.rejects(okx.get('/market/tickers'));
  assert.equal(okx.stats.requests, 3);
});
