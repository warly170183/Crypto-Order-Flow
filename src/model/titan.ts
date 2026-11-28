import type { Exchange } from '../data/crypto';
import type { Lang } from '../i18n/lang';
import { buildTradingOptions, computeTrendIndex, type TradingOption, type TrendIndex } from './analysis';
import type { BuildUpCode, Flow, FlowAsset, Side } from './flow';

export const TITAN_CHANNEL = 'titan:orderflow';
export const TITAN_MSG_TYPE = 'TITAN_ORDERFLOW_FEED';
export const TITAN_SYNC_REQ = 'TITAN_REQUEST_SYNC';

export interface TitanAssetSignal {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  changePct: number;
  change15mPct: number | null;
  side: Side;
  buildUp: {
    code: BuildUpCode;
    label: string;
    fresh: boolean;
  };
  oiValue: number | null;
  oiChangePct: number | null;
  funding: number | null;
  takerBuyShare: number | null;
  trendIndex: TrendIndex;
  checks: {
    held: number;
    counted: number;
  };
  levels: {
    support: number | null;
    resistance: number | null;
    zone15m: { low: number; high: number } | null;
  };
  tradingOptions: TradingOption[];
}

export interface TitanFeedPayload {
  schema: 'titan.crypto.orderflow.v1';
  module: 'crypto-order-flow';
  targetApp: 'Titán';
  generatedAt: string;
  asOf: string;
  source: string;
  exchangeMode: Exchange | 'auto';
  window: string;
  universe: string;
  marketPulse: {
    total: number;
    bullishCount: number;
    bearishCount: number;
    rangeboundCount: number;
    benchmarkSymbol: string | null;
    benchmarkChangePct: number | null;
    topSector: string | null;
    bottomSector: string | null;
  };
  assets: TitanAssetSignal[];
}

export function buildTitanPayload(
  flow: Flow,
  options: {
    exchangeMode?: Exchange | 'auto';
    universe?: string;
    lang?: Lang;
    symbol?: string;
  } = {},
): TitanFeedPayload {
  const lang = options.lang ?? 'es';
  const symbolFilter = options.symbol?.trim().toUpperCase();
  const sourceAssets = symbolFilter
    ? flow.assets.filter(a => a.symbol === symbolFilter)
    : flow.assets;

  const assets: TitanAssetSignal[] = sourceAssets.map((a: FlowAsset) => ({
    symbol: a.symbol,
    name: a.name,
    sector: a.sector,
    price: a.price,
    changePct: Number(a.changePct.toFixed(3)),
    change15mPct: a.change15mPct != null ? Number(a.change15mPct.toFixed(3)) : null,
    side: a.side,
    buildUp: {
      code: a.buildUp.code,
      label: a.buildUp.label,
      fresh: a.buildUp.fresh,
    },
    oiValue: a.oiValue,
    oiChangePct: a.oiChangePct != null ? Number(a.oiChangePct.toFixed(3)) : null,
    funding: a.funding,
    takerBuyShare: a.takerBuyShare != null ? Number(a.takerBuyShare.toFixed(4)) : null,
    trendIndex: computeTrendIndex(a, flow),
    checks: {
      held: a.checksHeld,
      counted: a.checksCounted,
    },
    levels: {
      support: a.support?.price ?? null,
      resistance: a.resistance?.price ?? null,
      zone15m: a.zone ? { low: a.zone.low, high: a.zone.high } : null,
    },
    tradingOptions: buildTradingOptions(a, flow, lang),
  }));

  assets.sort((a, b) => b.trendIndex.score - a.trendIndex.score || b.checks.held - a.checks.held);

  return {
    schema: 'titan.crypto.orderflow.v1',
    module: 'crypto-order-flow',
    targetApp: 'Titán',
    generatedAt: new Date().toISOString(),
    asOf: new Date(flow.asOf).toISOString(),
    source: flow.source,
    exchangeMode: options.exchangeMode ?? 'auto',
    window: flow.window.id,
    universe: options.universe ?? 'Top 80',
    marketPulse: {
      total: flow.assets.length,
      bullishCount: flow.bullish.length,
      bearishCount: flow.bearish.length,
      rangeboundCount: flow.rangebound.length,
      benchmarkSymbol: flow.benchmark?.symbol ?? null,
      benchmarkChangePct: flow.benchmark ? Number(flow.benchmark.changePct.toFixed(3)) : null,
      topSector: flow.sectors[0]?.label ?? null,
      bottomSector: flow.sectors.at(-1)?.label ?? null,
    },
    assets,
  };
}

export function publishToTitan(payload: TitanFeedPayload): { channels: string[] } {
  const channels: string[] = [];
  if (typeof window === 'undefined') return { channels };

  try {
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(TITAN_CHANNEL);
      bc.postMessage({ type: TITAN_MSG_TYPE, payload });
      bc.close();
      channels.push(`BroadcastChannel(${TITAN_CHANNEL})`);
    }
  } catch {
    /* ignore restricted contexts */
  }

  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: TITAN_MSG_TYPE, payload }, '*');
      channels.push('window.parent.postMessage');
    }
    if (window.opener) {
      window.opener.postMessage({ type: TITAN_MSG_TYPE, payload }, '*');
      channels.push('window.opener.postMessage');
    }
  } catch {
    /* ignore cross-origin postMessage blocks */
  }

  try {
    window.dispatchEvent(new CustomEvent(TITAN_MSG_TYPE, { detail: payload }));
    channels.push(`CustomEvent(${TITAN_MSG_TYPE})`);
  } catch {
    /* ignore */
  }

  return { channels };
}
