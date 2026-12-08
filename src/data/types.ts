/** One closed 5-minute bar. `v` is volume in base units. */
export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** Open interest at a moment, in base units (what the % change is read from). */
export interface OIPoint {
  t: number;
  oi: number;
}

/** Aggressive (market) volume in one period that starts at `t`. Only the ratio is used. */
export interface TakerPoint {
  t: number;
  buy: number;
  sell: number;
}

/** Open interest by strike: [strike, call OI, put OI]. */
export type StrikeRow = [number, number, number];

export interface OptionsBook {
  /** Contracts traded today, calls and puts. Null when the source has no volume. */
  callVol: number | null;
  putVol: number | null;
  strikes: StrikeRow[];
}

export interface AssetSeries {
  symbol: string;
  /** OKX instrument, e.g. BTC-USDT-SWAP. */
  instId: string;
  /** Position in the 24h turnover ranking, 0 = most traded. */
  volumeRank: number;
  name: string;
  sector: string;
  candles: Candle[];
  oi: OIPoint[];
  taker5m: TakerPoint[];
  taker15m: TakerPoint[];
  /** Latest open interest in USD. */
  oiUsd: number | null;
  /** Latest funding rate, as a fraction per interval. */
  funding: number | null;
  options?: OptionsBook | null;
  /** When the candles were last fetched successfully. */
  updatedAt: number;
}

export type MarketId = 'crypto';

export interface MarketData {
  market: MarketId;
  source: string;
  /** false when nothing could be refreshed: the data shown is old. */
  live: boolean;
  note?: string;
  /** End of the last closed 5-minute bar the board is read at. */
  asOf: number;
  benchmark: string;
  assets: AssetSeries[];
  /** Symbols picked but not loaded yet. */
  pending: string[];
  /** Symbols left off the board because their data is old. */
  stale: string[];
}
