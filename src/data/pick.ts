import { CRYPTO_ASSETS, CRYPTO_EXCLUDE } from './universe';

/** BTC-USDT-SWAP -> BTC; null for anything that is not a listed USDT perpetual. */
export function baseOf(instId: string): string | null {
  const m = /^([A-Z0-9]+)-USDT-SWAP$/.exec(instId);
  if (!m || CRYPTO_EXCLUDE.has(m[1]) || !(m[1] in CRYPTO_ASSETS)) return null;
  return m[1];
}

export interface Pick {
  instId: string;
  symbol: string;
}

/** BTC and ETH first, then by 24h turnover, up to `count`. */
export function pickUniverse(rows: Array<{ instId: string; turnover: number }>, count: number): Pick[] {
  const listed = rows
    .map(r => ({ ...r, symbol: baseOf(r.instId) }))
    .filter((r): r is typeof r & { symbol: string } => r.symbol != null && Number.isFinite(r.turnover))
    .sort((a, b) => b.turnover - a.turnover);
  const first = ['BTC', 'ETH'].flatMap(s => listed.filter(r => r.symbol === s));
  const rest = listed.filter(r => r.symbol !== 'BTC' && r.symbol !== 'ETH');
  return [...first, ...rest].slice(0, count).map(r => ({ instId: r.instId, symbol: r.symbol }));
}
