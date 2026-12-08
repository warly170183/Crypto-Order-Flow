import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Radar } from '../server/radar';
import { handleApi, APP_ID } from '../server/api';
import { BAR, floorTo } from '../src/data/time';
import { buildFlow } from '../src/model/flow';
import { oiChange, takerShare } from '../src/model/flow';
import type { AssetSeries } from '../src/data/types';

/** A fixed fake OKX: three coins, closed candles ending at the last closed bar. */
function fakeOkx(clock: { now: number }, opts: { dead?: () => boolean } = {}) {
  const stats = { requests: 0, rateLimited: 0 };
  const get = async (route: string, p: Record<string, string | number> = {}) => {
    stats.requests++;
    if (opts.dead?.()) throw new Error('network down');
    const last = floorTo(clock.now, BAR) - BAR;
    if (route === '/market/tickers')
      return ['BTC', 'ETH', 'SOL'].map((b, i) => ({ instId: `${b}-USDT-SWAP`, last: '100', volCcy24h: String(1000 - i) }));
    if (route === '/public/open-interest') return [];
    if (route === '/public/funding-rate') return [{ fundingRate: '0.0001' }];
    if (route === '/market/candles') {
      const n = Math.min(Number(p.limit), 600);
      const rows: string[][] = [['' + (last + BAR), '100', '101', '99', '100', '1', '1', '100', '0']];
      for (let i = 0; i < n; i++) rows.push([String(last - i * BAR), '100', '101', '99', String(100 + (i % 3) * 0.1), '5', '5', '500', '1']);
      return rows;
    }
    if (route.includes('open-interest-history')) {
      const n = Number(p.limit);
      return Array.from({ length: n }, (_, i) => [String(last - i * BAR), '1', String(1000 + i), '1']);
    }
    if (route.includes('taker-volume')) {
      const step = p.period === '15m' ? 3 * BAR : BAR;
      return Array.from({ length: Number(p.limit) }, (_, i) => [String(last - i * step), '40', '60']);
    }
    return [];
  };
  return { get, stats } as never;
}

test('radar: loads, drops the forming bar, reports ready', async () => {
  const clock = { now: Date.UTC(2026, 11, 5, 12, 2, 0) };
  const radar = new Radar({ okx: fakeOkx(clock), options: async () => null, now: () => clock.now });
  await radar.cycle();
  const { data, status } = radar.snapshot();
  assert.equal(status.phase, 'ready');
  assert.equal(data?.live, true);
  assert.equal(data?.assets.length, 3);
  for (const a of data!.assets) assert.ok(a.candles[a.candles.length - 1].t + BAR <= floorTo(clock.now, BAR));
});

test('radar: coins not loaded yet are pending, not shown', async () => {
  const clock = { now: Date.UTC(2026, 11, 5, 12, 2, 0) };
  const radar = new Radar({ okx: fakeOkx(clock), options: async () => null, now: () => clock.now });
  assert.equal(radar.snapshot().status.phase, 'starting');
  assert.equal(radar.snapshot().data, null);
});

test('radar: with OKX down and data aging, it goes offline and says it is not live', async () => {
  const clock = { now: Date.UTC(2026, 11, 5, 12, 2, 0) };
  let dead = false;
  const radar = new Radar({ okx: fakeOkx(clock, { dead: () => dead }), options: async () => null, now: () => clock.now });
  await radar.cycle();
  dead = true;
  clock.now += 10 * 60_000;
  await radar.cycle();
  const { data, status } = radar.snapshot();
  assert.equal(status.phase, 'offline');
  assert.equal(data?.live, false);
});

test('api: health names the app and carries the radar status', async () => {
  const clock = { now: Date.UTC(2026, 11, 5, 12, 2, 0) };
  const radar = new Radar({ okx: fakeOkx(clock), options: async () => null, now: () => clock.now });
  const r = handleApi('/api/health', new URLSearchParams(), radar);
  assert.equal(r.status, 200);
  assert.equal((r.body as { appId: string }).appId, APP_ID);
});

function series(n: { oiFrom?: number; takerCount?: number }, now: number): AssetSeries {
  const last = floorTo(now, BAR) - BAR;
  const candles = Array.from({ length: 576 }, (_, i) => {
    const t = last - (575 - i) * BAR;
    const c = 100 + i * 0.02;
    return { t, o: c, h: c + 0.2, l: c - 0.2, c, v: 10 };
  });
  const oi = Array.from({ length: 291 }, (_, i) => ({ t: last - (290 - i) * BAR, oi: 1000 + i })).filter((_, i) => i >= (n.oiFrom ?? 0));
  const taker5m = Array.from({ length: n.takerCount ?? 100 }, (_, i) => ({ t: last - (99 - i) * BAR, buy: 60, sell: 40 }));
  const taker15m = Array.from({ length: 100 }, (_, i) => ({ t: last - (99 - i) * 3 * BAR, buy: 60, sell: 40 }));
  return { symbol: 'X', instId: 'X-USDT-SWAP', volumeRank: 0, name: 'X', sector: 'other', candles, oi, taker5m, taker15m, oiUsd: 1, funding: 0, updatedAt: now };
}

test('oiChange is null when the history does not cover the window', () => {
  const now = Date.UTC(2026, 11, 5, 12, 2, 0);
  const asOf = floorTo(now, BAR);
  assert.ok(oiChange(series({}, now), asOf - 24 * 3600_000, asOf) != null);
  assert.equal(oiChange(series({ oiFrom: 200 }, now), asOf - 24 * 3600_000, asOf), null);
});

test('takerShare needs 80% of the periods', () => {
  const now = Date.UTC(2026, 11, 5, 12, 2, 0);
  const asOf = floorTo(now, BAR);
  assert.ok(Math.abs(takerShare(series({}, now), asOf - 3600_000, asOf, 60)! - 0.6) < 1e-9);
  assert.equal(takerShare(series({ takerCount: 6 }, now), asOf - 3600_000, asOf, 60), null);
});

test('buildFlow: missing OI shows NO_DATA, not NEUTRAL', () => {
  const now = Date.UTC(2026, 11, 5, 12, 2, 0);
  const mk = (s: string, oiFrom: number) => ({ ...series({ oiFrom }, now), symbol: s, instId: `${s}-USDT-SWAP` });
  const data = { market: 'crypto' as const, source: 'OKX perps', live: true, asOf: floorTo(now, BAR), benchmark: 'BTC', assets: [mk('BTC', 0), mk('ETH', 280)], pending: [], stale: [] };
  const flow = buildFlow(data, '24h');
  const eth = flow.assets.find(a => a.symbol === 'ETH');
  assert.equal(eth?.buildUp.code, 'NO_DATA');
});
