/**
 * Compares the volume the footprint engine rebuilds from OKX trades against OKX's own 5-minute candles.
 * Usage: npm run comprobar-volumen -- BTC 2     (symbol, hours of history; defaults BTC 1)
 * A healthy result is a difference below 0.1 % on every bar.
 */
import { okxClient } from '../server/okx/http';
import { fetchInstrument } from '../server/okx/instruments';
import { FlowSession } from '../server/flow/session';

const symbol = (process.argv[2] ?? 'BTC').toUpperCase();
const hours = Math.max(1, Math.min(12, Number(process.argv[3] ?? 1)));
const instId = `${symbol}-USDT-SWAP`;
const TF = 300_000;

const okx = okxClient();
const inst = await fetchInstrument(okx, instId);
const s = new FlowSession(symbol, inst, { okx, now: Date.now, log: m => console.log(m) });
s.onSubscribed();
s.startRecovery(hours);
const t0 = Date.now();
process.stdout.write(`Recovering ${hours} h of ${instId} trades`);
while (!s.recovery.done && s.recovery.running) {
  await new Promise(r => setTimeout(r, 2000));
  process.stdout.write('.');
}
console.log(`\n${s.book.length.toLocaleString()} trades in ${((Date.now() - t0) / 1000).toFixed(0)} s, coverage ${(s.book.coverage() * 100).toFixed(3)} %, holes ${s.book.holes.length}`);
if (s.recovery.error) console.log(`Recovery error: ${s.recovery.error}`);

const view = s.view({ tf: TF, group: 'auto', bars: 120, ratio: 3 }, 'open', Date.now());
const candles = await okx.get<string[]>('/market/candles', { instId, bar: '5m', limit: Math.min(300, hours * 12 + 6) });
const official = new Map(candles.filter(c => c[8] === '1').map(c => [Number(c[0]), Number(c[6])]));

let worst = 0;
let compared = 0;
console.log('\n  bar    footprint   OKX candle   difference');
for (const b of view.bars) {
  const ref = official.get(b.t);
  if (ref == null || b.open || b.gap) continue;
  // The newest history trades arrive with a short delay: skip bars that end within the last 2 minutes.
  if (b.t + TF > Date.now() - 120_000) continue;
  const diff = ref > 0 ? ((b.vol - ref) / ref) * 100 : 0;
  worst = Math.max(worst, Math.abs(diff));
  compared++;
  console.log(`  ${new Date(b.t).toTimeString().slice(0, 5)}  ${b.vol.toFixed(3).padStart(10)}  ${ref.toFixed(3).padStart(11)}  ${diff >= 0 ? '+' : ''}${diff.toFixed(4)} %`);
}
console.log(`\n${compared} bars compared. Largest difference: ${worst.toFixed(4)} %  ${compared && worst < 0.1 ? 'OK' : 'CHECK'}`);
s.dispose();
process.exit(compared && worst < 0.1 ? 0 : 1);
