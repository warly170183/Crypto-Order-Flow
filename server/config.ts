import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface FlowConfig {
  port: number;
  host: string;
  crypto: {
    enabled: boolean;
    count: number;
    refreshSeconds: number;
    exchange: 'auto' | 'binance' | 'bybit' | 'okx' | 'gate';
  };
  demo: boolean;
  cryptoFile: string | null;
}

export const ROOT = resolve(import.meta.dirname, '..');

const DEFAULTS: FlowConfig = {
  port: 3000,
  host: '0.0.0.0',
  crypto: { enabled: true, count: 80, refreshSeconds: 60, exchange: 'auto' },
  demo: false,
  cryptoFile: null,
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export function loadConfig(env: NodeJS.ProcessEnv = process.env, file = resolve(ROOT, 'flow.config.json')): FlowConfig {
  let fromFile: DeepPartial<FlowConfig> = {};
  try {
    fromFile = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`flow.config.json is not valid JSON: ${(e as Error).message}`);
  }
  const cfg: FlowConfig = {
    ...DEFAULTS,
    ...fromFile,
    crypto: { ...DEFAULTS.crypto, ...fromFile.crypto },
  } as FlowConfig;
  const num = (v: string | undefined) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  cfg.port = num(env.PORT) ?? cfg.port;
  cfg.host = env.HOST ?? cfg.host;
  if (env.FLOW_DEMO === '1' || env.FLOW_DEMO === 'true') cfg.demo = true;
  if (env.FLOW_CRYPTO === '0') cfg.crypto.enabled = false;
  if (env.FLOW_CRYPTO_EXCHANGE && ['auto', 'binance', 'bybit', 'okx', 'gate'].includes(env.FLOW_CRYPTO_EXCHANGE)) {
    cfg.crypto.exchange = env.FLOW_CRYPTO_EXCHANGE as FlowConfig['crypto']['exchange'];
  }
  cfg.crypto.count = Math.min(150, Math.max(5, num(env.FLOW_CRYPTO_COUNT) ?? cfg.crypto.count));
  cfg.cryptoFile = env.FLOW_CRYPTO_FILE ? resolve(env.FLOW_CRYPTO_FILE) : cfg.cryptoFile;
  return cfg;
}
