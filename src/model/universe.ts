import type { MarketData } from '../data/types';

/**
 * Crypto universe options follow the venue's 24h volume ranking.
 */
export type UniverseId = 'top20' | 'top40' | 'top80';

export interface UniverseDef {
  id: UniverseId;
  label: string;
  hint: string;
}

export const UNIVERSES: UniverseDef[] = [
  { id: 'top20', label: 'Top 20', hint: 'the 20 most-traded perpetuals' },
  { id: 'top40', label: 'Top 40', hint: 'the 40 most-traded perpetuals' },
  { id: 'top80', label: 'Top 80', hint: 'the 80 most-traded perpetuals' },
];

export const DEFAULT_UNIVERSE: UniverseId = 'top40';

export const universeDef = (id: string | null | undefined): UniverseDef =>
  UNIVERSES.find(u => u.id === id) ?? UNIVERSES.find(u => u.id === DEFAULT_UNIVERSE)!;

/** The symbols in a universe, by volume rank. The benchmark (BTC) is always included. */
export function selectUniverse(data: MarketData, id: UniverseId): Set<string> {
  const def = universeDef(id);
  const count = def.id === 'top20' ? 20 : def.id === 'top80' ? 80 : 40;
  const set = new Set(data.assets.filter(a => a.volumeRank < count).map(a => a.symbol));
  set.add(data.benchmark);
  return set;
}
