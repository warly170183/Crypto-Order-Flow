/** Public OKX REST calls, spaced per route so the board does not trip the rate limits. */
export const OKX = 'https://www.okx.com/api/v5';

/**
 * [requests, per milliseconds] by route. Deliberately conservative: not confirmed
 * against the official documentation from the build machine.
 */
export const LIMITS: Record<string, [number, number]> = {
  '/market/tickers': [10, 2000],
  '/market/history-trades': [4, 1000],
  '/public/instruments': [10, 2000],
  '/market/candles': [20, 2000],
  '/public/open-interest': [10, 2000],
  '/public/funding-rate': [10, 2000],
  '/rubik/stat/contracts/open-interest-history': [5, 2000],
  '/rubik/stat/taker-volume-contract': [5, 2000],
};

export interface ClientDeps {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
}

export class OkxError extends Error {}

export function okxClient(deps: ClientDeps = {}) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise(r => setTimeout(r, ms)));
  const nextAt = new Map<string, number>();
  const stats = { requests: 0, rateLimited: 0 };

  async function turn(route: string) {
    const [count, windowMs] = LIMITS[route] ?? [5, 2000];
    const t = now();
    const at = Math.max(t, nextAt.get(route) ?? 0);
    nextAt.set(route, at + windowMs / count);
    if (at > t) await sleep(at - t);
  }

  async function get<T>(route: string, params: Record<string, string | number> = {}): Promise<T[]> {
    const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const url = `${OKX}${route}${query ? `?${query}` : ''}`;
    for (let attempt = 0; ; attempt++) {
      await turn(route);
      stats.requests++;
      try {
        const res = await doFetch(url, { signal: AbortSignal.timeout(12_000) });
        const body = res.status === 429 ? null : ((await res.json().catch(() => null)) as { code?: string; msg?: string; data?: T[] } | null);
        if (res.status === 429 || body?.code === '50011') {
          stats.rateLimited++;
          nextAt.set(route, now() + 2000 * (attempt + 1));
          throw new OkxError('OKX rate limit');
        }
        if (!res.ok) throw new OkxError(`OKX ${res.status} on ${route}`);
        if (!body || body.code !== '0' || !Array.isArray(body.data)) throw new OkxError(body?.msg || `OKX code ${body?.code} on ${route}`);
        return body.data;
      } catch (e) {
        if (attempt >= 2) throw e;
        await sleep(600 * (attempt + 1));
      }
    }
  }

  return { get, stats };
}

export type OkxClient = ReturnType<typeof okxClient>;
