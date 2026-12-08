// Lee las tres rutas que Titán consume: salud, radar y order flow. Uso: node scripts/leer-titan.mjs
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
let base;
try {
  base = JSON.parse(readFileSync(resolve(root, 'datos', 'runtime.json'), 'utf8')).url;
} catch {
  base = 'http://127.0.0.1:4350';
  console.log('No hay datos/runtime.json (la app no esta abierta). Pruebo en', base);
}

const get = async path => {
  const res = await fetch(base + path, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};

try {
  const health = await get('/api/health');
  console.log(`Salud: app ${health.appId} ${health.version}, radar ${health.radar.phase} (${health.radar.loaded}/${health.radar.total})`);
  const radar = await get('/api/titan/radar');
  console.log(`Radar (${radar.schema}): disponible=${radar.available}, al alza ${radar.counts?.bullish ?? '-'}, a la baja ${radar.counts?.bearish ?? '-'}, en rango ${radar.counts?.rangebound ?? '-'}, hasta ${radar.asOf ?? '-'}`);
  const flow = await get('/api/titan/orderflow');
  console.log(`Order flow (${flow.schema}): disponible=${flow.available}, perpetuos abiertos ${flow.sessions.length}`);
  for (const s of flow.sessions) {
    const v = s.ultimaVela5m;
    console.log(`  ${s.symbol}: ${s.estado.trades} operaciones, cobertura ${(s.estado.cobertura * 100).toFixed(2)} %, huecos ${s.estado.huecos}, atrasado=${s.estado.stale}` + (v ? `, ultima vela 5m delta ${v.delta}` : ''));
  }
} catch (e) {
  console.error('No se pudo leer la app:', e.message);
  process.exit(1);
}
