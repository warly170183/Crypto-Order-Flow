import type { OptionsBook, StrikeRow } from '../src/data/types';
import { MIN } from '../src/data/time';

/** Deribit option open interest for BTC and ETH: the put/call walls. */
const DERIBIT = 'https://www.deribit.com/api/v2/public/get_book_summary_by_currency';
const MONTHS: Record<string, number> = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

export function parseDeribit(name: string): { expiry: number; strike: number; side: 'C' | 'P' } | null {
  const m = /^[A-Z_]+-(\d{1,2})([A-Z]{3})(\d{2})-(\d+(?:d\d+)?)-([CP])$/.exec(name);
  if (!m || MONTHS[m[2]] == null) return null;
  return { expiry: Date.UTC(2000 + +m[3], MONTHS[m[2]], +m[1], 8), strike: +m[4].replace('d', '.'), side: m[5] as 'C' | 'P' };
}

export function deribitStrikes(rows: Array<{ instrument_name: string; open_interest: number; volume: number }>, now: number): OptionsBook {
  const byStrike = new Map<number, StrikeRow>();
  let callVol = 0;
  let putVol = 0;
  for (const r of rows) {
    const p = parseDeribit(r.instrument_name);
    if (!p || p.expiry < now || p.expiry > now + 35 * 1440 * MIN) continue;
    const row = byStrike.get(p.strike) ?? [p.strike, 0, 0];
    if (p.side === 'C') {
      row[1] += r.open_interest;
      callVol += r.volume;
    } else {
      row[2] += r.open_interest;
      putVol += r.volume;
    }
    byStrike.set(p.strike, row);
  }
  return { callVol, putVol, strikes: [...byStrike.values()].sort((a, b) => a[0] - b[0]) };
}

export async function fetchOptions(currency: 'BTC' | 'ETH'): Promise<OptionsBook | null> {
  const res = await fetch(`${DERIBIT}?currency=${currency}&kind=option`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Deribit ${res.status}`);
  const body = (await res.json()) as { result: Array<{ instrument_name: string; open_interest: number; volume: number }> };
  const book = deribitStrikes(body.result, Date.now());
  return book.strikes.length ? book : null;
}
