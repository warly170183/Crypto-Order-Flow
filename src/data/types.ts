/** One 5-minute bar. `tb` is the volume bought by aggressive buyers (taker buy), where the venue reports it. */
export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  tb?: number;
}

/** Open interest at a moment, in contracts / base units (what the % change is read from). */
export interface OIPoint {
  t: number;
  oi: number;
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
  /** Exchange symbol, when it differs from the display symbol (e.g. 1000PEPEUSDT). */
  venueSymbol?: string;
  name: string;
  sector: string;
  candles: Candle[];
  /** Perpetual open interest through the session. */
  oi?: OIPoint[];
  /** Latest open interest in USD. */
  oiUsd?: number | null;
  /** Latest funding rate, as a fraction per interval. */
  funding?: number | null;
  options?: OptionsBook | null;
}

export type MarketId = 'crypto';

export interface MarketData {
  market: MarketId;
  /** Shown in the status line: "Binance perps", "Demo market", … */
  source: string;
  /** true while the data follows the clock; false for a replay or a saved session. */
  live: boolean;
  /** e.g. "simulated prices" */
  note?: string;
  asOf: number;
  benchmark: string;
  assets: AssetSeries[];
}
