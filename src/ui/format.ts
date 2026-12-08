export const signedPct = (v: number | null | undefined, digits = 2) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${abs.toFixed(abs >= 100 ? 0 : digits)}%`;
};

export const tilePct = (v: number) => signedPct(v, Math.abs(v) >= 10 ? 1 : 2);

export function price(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  const digits = abs >= 10000 ? 0 : abs >= 100 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs >= 0.0001 ? 6 : 8;
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function signedPrice(v: number): string {
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${price(Math.abs(v))}`;
}

export function compactUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
}

export function clock(t: number): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t));
}

export function dayLabel(t: number, locale = 'en'): string {
  const loc = locale === 'es' ? 'es-ES' : 'en-US';
  return new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(t));
}

export const SHORT_BUILDUP: Record<string, string> = {
  LONG_BUILD: 'Long build-up',
  SHORT_COVER: 'Short covering',
  SHORT_BUILD: 'Short build-up',
  LONG_UNWIND: 'Long unwinding',
  NEUTRAL: 'No new positions',
  NO_DATA: 'No OI data',
};

export function shortPrice(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 10000) return Math.round(v).toLocaleString('en-US');
  if (abs >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (abs >= 100) return v.toFixed(1);
  if (abs >= 1) return v.toFixed(2);
  return v.toPrecision(3);
}
