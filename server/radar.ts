import type { AssetSeries, MarketData, OptionsBook } from '../src/data/types';
import { CRYPTO_ASSETS } from '../src/data/universe';
import { pickUniverse, type Pick } from '../src/data/pick';
import { BAR, MIN, floorTo } from '../src/data/time';
import { CANDLE_BARS, OI_POINTS, STEP, TAKER_POINTS, fetchCandles, fetchFunding, fetchOi, fetchTaker, mergeTail } from './okx/data';
import { okxClient, type OkxClient } from './okx/http';
import { fetchOptions } from './deribit';

export const UNIVERSE_SIZE = 80;
const CYCLE_MS = 60_000;
const UNIVERSE_MS = 30 * MIN;
/** An asset is old if its last good fetch, or its last closed bar, is further back than this. */
const STALE_FETCH_MS = 4 * MIN;
const STALE_BARS = 2;

export type RadarPhase = 'starting' | 'loading' | 'ready' | 'offline' | 'error';

export interface RadarStatus {
  mode: 'live';
  phase: RadarPhase;
  total: number;
  loaded: number;
  stale: number;
  message: string | null;
  lastRefresh: number | null;
  rateLimited: number;
}

export interface RadarOptions {
  okx?: OkxClient;
  options?: (currency: 'BTC' | 'ETH') => Promise<OptionsBook | null>;
  now?: () => number;
  log?: (msg: string) => void;
}

export class Radar {
  private readonly okx: OkxClient;
  private readonly getOptions: (currency: 'BTC' | 'ETH') => Promise<OptionsBook | null>;
  private readonly now: () => number;
  private readonly log: (msg: string) => void;
  private picks: Pick[] = [];
  private pickedAt = 0;
  private readonly assets = new Map<string, AssetSeries>();
  private oiUsd = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private lastError: string | null = null;
  private lastRefresh: number | null = null;
  private failures = 0;
  version = 0;

  constructor(opts: RadarOptions = {}) {
    this.okx = opts.okx ?? okxClient();
    this.getOptions = opts.options ?? fetchOptions;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => {});
  }

  start() {
    const loop = async () => {
      const began = this.now();
      await this.cycle();
      if (this.stopped) return;
      // Back off while nothing answers; otherwise one pass a minute.
      const wait = this.failures ? Math.min(CYCLE_MS, 5000 * 2 ** (this.failures - 1)) : Math.max(1000, CYCLE_MS - (this.now() - began));
      this.timer = setTimeout(loop, wait);
    };
    void loop();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  /** One pass: refresh the list when due, then load or update every asset. */
  async cycle() {
    try {
      if (!this.picks.length || this.now() - this.pickedAt > UNIVERSE_MS) await this.pickAssets();
      await this.refreshOiUsd();
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      if (!this.picks.length) {
        this.failures++;
        this.version++;
        this.log(`Radar: OKX did not answer (${this.lastError})`);
        return;
      }
    }
    let ok = 0;
    let next = 0;
    const worker = async () => {
      while (!this.stopped && next < this.picks.length) {
        const rank = next++;
        if (await this.update(this.picks[rank], rank)) ok++;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (ok) {
      this.failures = 0;
      this.lastError = null;
      this.lastRefresh = this.now();
      this.log(`Radar: ${ok}/${this.picks.length} updated`);
    } else {
      this.failures++;
      this.log(`Radar: no asset could be updated (${this.lastError})`);
    }
    this.version++;
  }

  private async pickAssets() {
    const tickers = await this.okx.get<{ instId: string; last: string; volCcy24h: string }>('/market/tickers', { instType: 'SWAP' });
    const picks = pickUniverse(tickers.map(t => ({ instId: t.instId, turnover: +t.volCcy24h * +t.last })), UNIVERSE_SIZE);
    if (!picks.length) throw new Error('OKX listed no usable perpetuals');
    this.picks = picks;
    this.pickedAt = this.now();
    const keep = new Set(picks.map(p => p.symbol));
    for (const symbol of this.assets.keys()) if (!keep.has(symbol)) this.assets.delete(symbol);
    for (const currency of ['BTC', 'ETH'] as const) {
      const options = await this.getOptions(currency).catch(() => null);
      const asset = this.assets.get(currency);
      if (asset) asset.options = options;
      this.pendingOptions.set(currency, options);
    }
  }

  private readonly pendingOptions = new Map<string, OptionsBook | null>();

  private async refreshOiUsd() {
    const rows = await this.okx.get<{ instId: string; oiUsd: string }>('/public/open-interest', { instType: 'SWAP' }).catch(() => null);
    this.oiUsd = new Map((rows ?? []).map(r => [r.instId, +r.oiUsd]));
  }

  private async update(pick: Pick, rank: number): Promise<boolean> {
    const held = this.assets.get(pick.symbol);
    const { instId, symbol } = pick;
    const soft = <T>(p: Promise<T>) => p.catch(() => null);
    try {
      // Short tails once loaded; a full reload when a tail no longer joins up.
      let candles = held ? mergeTail(held.candles, await fetchCandles(this.okx, instId, 12), CANDLE_BARS, BAR) : null;
      candles ??= await fetchCandles(this.okx, instId, CANDLE_BARS);
      if (!candles.length) throw new Error(`no closed candles for ${instId}`);

      // OI and taker volume may fail on their own: the model then says "no data" once they age.
      const series = async <T extends { t: number }>(old: T[] | undefined, tail: () => Promise<T[]>, full: () => Promise<T[]>, keep: number, step: number) => {
        if (old?.length) {
          const fresh = await soft(tail());
          if (!fresh) return old;
          const merged = mergeTail(old, fresh, keep, step);
          if (merged) return merged;
        }
        return (await soft(full())) ?? old ?? [];
      };
      const [oi, taker5m, taker15m, funding] = await Promise.all([
        series(held?.oi, () => fetchOi(this.okx, instId, 12), () => fetchOi(this.okx, instId, OI_POINTS), OI_POINTS, BAR),
        series(held?.taker5m, () => fetchTaker(this.okx, instId, '5m', 12), () => fetchTaker(this.okx, instId, '5m', TAKER_POINTS), TAKER_POINTS, BAR),
        series(held?.taker15m, () => fetchTaker(this.okx, instId, '15m', 8), () => fetchTaker(this.okx, instId, '15m', TAKER_POINTS), TAKER_POINTS, STEP.taker15m),
        soft(fetchFunding(this.okx, instId)),
      ]);
      const [name, sector] = CRYPTO_ASSETS[symbol] ?? [symbol, 'other'];
      this.assets.set(symbol, {
        symbol,
        instId,
        volumeRank: rank,
        name,
        sector,
        candles,
        oi,
        taker5m,
        taker15m,
        oiUsd: this.oiUsd.get(instId) ?? null,
        funding,
        options: held?.options ?? this.pendingOptions.get(symbol) ?? null,
        updatedAt: this.now(),
      });
      this.version++;
      return true;
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      return false;
    }
  }

  private isStale(a: AssetSeries, now: number) {
    const lastClose = a.candles[a.candles.length - 1].t + BAR;
    return now - a.updatedAt > STALE_FETCH_MS || floorTo(now, BAR) - lastClose > STALE_BARS * BAR;
  }

  /** What the board is drawn from. Old assets are left out unless everything is old. */
  snapshot(): { data: MarketData | null; status: RadarStatus; version: string } {
    const now = this.now();
    const loaded = this.picks.map(p => this.assets.get(p.symbol)).filter((a): a is AssetSeries => a != null);
    const pending = this.picks.filter(p => !this.assets.has(p.symbol)).map(p => p.symbol);
    const stale = loaded.filter(a => this.isStale(a, now));
    const offline = loaded.length > 0 && stale.length === loaded.length;
    const shown = offline ? loaded : loaded.filter(a => !stale.includes(a));
    const asOf = offline ? Math.max(...loaded.map(a => a.candles[a.candles.length - 1].t + BAR)) : floorTo(now, BAR);
    const phase: RadarPhase = offline
      ? 'offline'
      : !loaded.length
        ? this.failures ? 'error' : this.picks.length ? 'loading' : 'starting'
        : pending.length && this.lastRefresh == null ? 'loading' : 'ready';
    const status: RadarStatus = {
      mode: 'live',
      phase,
      total: this.picks.length,
      loaded: loaded.length,
      stale: stale.length,
      message: this.lastError,
      lastRefresh: this.lastRefresh,
      rateLimited: this.okx.stats.rateLimited,
    };
    const data: MarketData | null = shown.length
      ? {
          market: 'crypto',
          source: 'OKX perps',
          live: !offline,
          asOf,
          benchmark: 'BTC',
          assets: shown,
          pending,
          stale: stale.map(a => a.symbol),
        }
      : null;
    return { data, status, version: `${this.version}-${asOf}-${shown.length}-${stale.length}-${phase}` };
  }
}
