import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { FlowHub } from '../server/flow/hub';
import { handleFlow, parseView, trusted } from '../server/flow/routes';
import { fakeOkx, until } from './helpers/fakeOkx';

test('parseView accepts defaults and rejects what is out of range', () => {
  const ok = parseView(new URLSearchParams('symbol=btc'));
  assert.ok(typeof ok !== 'string');
  if (typeof ok !== 'string') {
    assert.equal(ok.symbol, 'BTC');
    assert.deepEqual(ok.view, { tf: 300_000, group: 'auto', bars: 40, ratio: 3 });
    assert.equal(ok.hours, 4);
  }
  for (const q of ['', 'symbol=BT/C', 'symbol=BTC&tf=1234', 'symbol=BTC&group=0', 'symbol=BTC&group=x', 'symbol=BTC&bars=500', 'symbol=BTC&ratio=1', 'symbol=BTC&hours=13']) {
    assert.equal(typeof parseView(new URLSearchParams(q)), 'string', q);
  }
});

test('trusted needs the app header and an own origin', () => {
  const r = (h: Record<string, string>) => ({ headers: h }) as never;
  assert.equal(trusted(r({}), 4350), false);
  assert.equal(trusted(r({ 'x-cof': '1' }), 4350), true);
  assert.equal(trusted(r({ 'x-cof': '1', origin: 'http://127.0.0.1:4350' }), 4350), true);
  assert.equal(trusted(r({ 'x-cof': '1', origin: 'http://evil.example' }), 4350), false);
  assert.equal(trusted(r({ origin: 'http://127.0.0.1:4350' }), 4350), false);
});

test('stream sends views, controls are protected, and a closed session is announced', async () => {
  const fake = await fakeOkx(400, { spacingMs: 1000 });
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls });
  const radar = { snapshot: () => ({ data: { assets: [{ symbol: 'TEST', instId: 'TEST-USDT-SWAP' }] } }) } as never;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (!handleFlow(req, res, url, { hub, radar, port: () => (server.address() as AddressInfo).port, log: () => {} })) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ctrl = new AbortController();
  try {
    assert.equal((await fetch(`${base}/api/orderflow/stream?symbol=NOPE`)).status, 404);
    assert.equal((await fetch(`${base}/api/orderflow/stream?symbol=TEST&tf=7`)).status, 400);

    const res = await fetch(`${base}/api/orderflow/stream?symbol=TEST&tf=60000&hours=1`, { signal: ctrl.signal });
    assert.equal(res.headers.get('content-type'), 'text/event-stream');
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let text = '';
    const pump = (async () => {
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done) return;
        text += dec.decode(value);
      }
    })();
    await until(() => text.includes('data: '), 5000);
    const first = JSON.parse(text.split('data: ')[1].split('\n')[0]);
    assert.equal(first.symbol, 'TEST');
    assert.ok(first.status.recovery.hours === 1);
    assert.equal(hub.get('TEST')!.viewers, 1);

    // controls
    const post = (path: string, headers: Record<string, string>, b: unknown) =>
      fetch(`${base}/api/orderflow/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) });
    assert.equal((await post('recover', {}, { symbol: 'TEST', hours: 2 })).status, 403);
    assert.equal((await post('recover', { 'x-cof': '1' }, { symbol: 'TEST', hours: 99 })).status, 400);
    assert.equal((await post('recover', { 'x-cof': '1' }, { symbol: 'NONE', hours: 2 })).status, 404);
    assert.equal((await post('recover', { 'x-cof': '1' }, { symbol: 'TEST', hours: 2 })).status, 200);
    assert.equal(hub.get('TEST')!.recovery.hours, 2);
    assert.equal((await post('stop', { 'x-cof': '1' }, { symbol: 'TEST' })).status, 200);
    assert.equal(hub.get('TEST')!.recovery.running, false);

    // closing the session ends the stream with a clear reason
    assert.equal((await post('close', { 'x-cof': '1' }, { symbol: 'TEST' })).status, 200);
    await until(() => text.includes('event: closed'), 4000);
    await pump;
  } finally {
    ctrl.abort();
    hub.stopAll();
    server.closeAllConnections();
    server.close();
    await fake.close();
  }
});
