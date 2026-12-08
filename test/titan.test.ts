import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FlowHub } from '../server/flow/hub';
import { Radar } from '../server/radar';
import { ORDERFLOW_SCHEMA, RADAR_SCHEMA, titanOrderflow, titanRadar } from '../server/titan';
import { fakeOkx, until } from './helpers/fakeOkx';

test('radar contract: tagged, and honest when nothing is loaded', () => {
  const radar = new Radar({ okx: { get: async () => [], stats: { requests: 0, rateLimited: 0 } } as never, options: async () => null });
  const r = titanRadar(radar, Date.UTC(2026, 11, 8)).body as Record<string, unknown>;
  assert.equal(r.schema, RADAR_SCHEMA);
  assert.equal(r.available, false);
  assert.ok(r.estado);
  assert.ok(Array.isArray(r.notas));
});

test('orderflow contract: nothing open means available=false and no download starts', async () => {
  const fake = await fakeOkx(20);
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls });
  try {
    const before = (fake.okx as { calls: string[] }).calls.length;
    const empty = titanOrderflow(hub, new URLSearchParams(), 1).body as { schema: string; available: boolean; sessions: unknown[] };
    assert.equal(empty.schema, ORDERFLOW_SCHEMA);
    assert.equal(empty.available, false);
    assert.equal(empty.sessions.length, 0);
    assert.equal((fake.okx as { calls: string[] }).calls.length, before, 'reading must not call OKX');
    assert.equal(hub.list().length, 0, 'reading must not open a perpetual');
  } finally {
    hub.stopAll();
    await fake.close();
  }
});

test('orderflow contract: an open perpetual is described with its state', async () => {
  const fake = await fakeOkx(600, { spacingMs: 2000 });
  const hub = new FlowHub({ okx: fake.okx, urls: fake.urls });
  try {
    const s = await hub.open('TEST', 'TEST-USDT-SWAP');
    s.startRecovery(1);
    await until(() => s.recovery.done);
    await until(() => hub.socket().state === 'open');
    const body = titanOrderflow(hub, new URLSearchParams('symbol=test'), Date.now()).body as {
      available: boolean;
      sessions: Array<Record<string, any>>;
    };
    assert.equal(body.available, true);
    const x = body.sessions[0];
    assert.equal(x.symbol, 'TEST');
    assert.equal(x.estado.trades, 600);
    assert.equal(x.estado.cobertura, 1);
    assert.equal(x.estado.huecos, 0);
    assert.ok(x.ultimaVela5m && typeof x.ultimaVela5m.delta === 'number');
    assert.ok(x.perfil.vah >= x.perfil.val);
    assert.equal(titanOrderflow(hub, new URLSearchParams('symbol=OTHER'), 1).body && (titanOrderflow(hub, new URLSearchParams('symbol=OTHER'), 1).body as { available: boolean }).available, false);
  } finally {
    hub.stopAll();
    await fake.close();
  }
});
