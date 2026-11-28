import { readFileSync } from 'node:fs';
import { FEEDS, type Exchange } from '../src/data/crypto';
import { demoCrypto } from '../src/data/demo';
import type { MarketData } from '../src/data/types';
import { buildFlow, type Flow, type WindowId } from '../src/model/flow';
import { selectUniverse, universeDef, type UniverseId } from '../src/model/universe';
import type { FlowConfig } from './config';
import { CryptoEngine, type CryptoStatus } from './crypto/engine';

export type ExchangeChoice = 'auto' | Exchange;

export function parseExchange(raw: string | null | undefined): ExchangeChoice | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v === 'auto') return 'auto';
  return v in FEEDS ? (v as Exchange) : null;
}

export interface MarketSnapshot {
  data: MarketData | null;
  version: string;
  status: MarketStatus;
}

export interface MarketStatus {
  mode: 'live' | 'demo' | 'file' | 'off';
  phase: 'starting' | 'loading' | 'ready' | 'error' | 'off';
  message: string | null;
  source?: string | null;
  lastRefresh?: number | null;
}

const DEMO_TICK = 30_000;

export class Store {
  readonly crypto: CryptoEngine | null = null;
  private readonly engines = new Map<ExchangeChoice, CryptoEngine>();
  private fileData: MarketData | null = null;
  private flows = new Map<string, Flow>();

  constructor(private readonly cfg: FlowConfig, private readonly log: (m: string) => void = console.log) {
    if (!cfg.demo && cfg.crypto.enabled && !cfg.cryptoFile) {
      this.crypto = new CryptoEngine({
        count: cfg.crypto.count,
        refreshSeconds: cfg.crypto.refreshSeconds,
        exchange: cfg.crypto.exchange,
        log,
      });
      this.engines.set(cfg.crypto.exchange, this.crypto);
    }
    if (cfg.cryptoFile) {
      this.fileData = JSON.parse(readFileSync(cfg.cryptoFile, 'utf8')) as MarketData;
    }
  }

  async start() {
    await this.crypto?.start().catch(e => this.log(`Crypto: ${e}`));
  }

  stop() {
    for (const engine of this.engines.values()) engine.stop();
  }

  private engineFor(exchange?: ExchangeChoice | null): CryptoEngine | null {
    const key = exchange ?? this.cfg.crypto.exchange;
    let engine = this.engines.get(key);
    if (!engine && !this.cfg.demo && this.cfg.crypto.enabled && !this.cfg.cryptoFile) {
      engine = new CryptoEngine({
        count: this.cfg.crypto.count,
        refreshSeconds: this.cfg.crypto.refreshSeconds,
        exchange: key,
        log: this.log,
      });
      this.engines.set(key, engine);
      void engine.start().catch(e => this.log(`Crypto (${key}): ${e}`));
    }
    return engine ?? this.crypto;
  }

  snapshot(now = Date.now(), exchange?: ExchangeChoice | null): MarketSnapshot {
    if (!this.cfg.crypto.enabled) {
      return { data: null, version: 'off', status: { mode: 'off', phase: 'off', message: 'the crypto board is turned off in the settings' } };
    }
    if (this.fileData) {
      return { data: this.fileData, version: 'file', status: { mode: 'file', phase: 'ready', message: null, source: this.fileData.source } };
    }
    if (this.cfg.demo) {
      const tick = Math.floor(now / DEMO_TICK) * DEMO_TICK;
      const data = demoCrypto(tick, 60);
      return { data, version: `demo-${tick}`, status: { mode: 'demo', phase: 'ready', message: 'demo mode (simulated prices)', source: data.source } };
    }
    const ex = exchange ?? this.cfg.crypto.exchange;
    const engine = this.engineFor(ex);
    if (engine) {
      const data = engine.marketData();
      return { data, version: `crypto-${ex}-${engine.version}`, status: cryptoStatus(engine.status) };
    }
    return { data: null, version: 'none', status: { mode: 'off', phase: 'off', message: 'no source' } };
  }

  flow(windowId: WindowId, universe: UniverseId, exchange?: ExchangeChoice | null): { flow: Flow; snapshot: MarketSnapshot } | null {
    const snapshot = this.snapshot(Date.now(), exchange);
    if (!snapshot.data) return null;
    const key = `${snapshot.version}|${windowId}|${universe}`;
    let flow = this.flows.get(key);
    if (!flow) {
      flow = buildFlow(snapshot.data, windowId, { symbols: selectUniverse(snapshot.data, universeDef(universe).id) });
      if (this.flows.size > 40) this.flows.clear();
      this.flows.set(key, flow);
    }
    return { flow, snapshot };
  }
}

function cryptoStatus(s: CryptoStatus): MarketStatus {
  return {
    mode: 'live',
    phase: s.phase,
    message: s.phase === 'error' ? s.lastError : s.phase === 'loading' ? 'loading the most-traded perpetuals' : null,
    source: s.source,
    lastRefresh: s.lastRefresh,
  };
}
