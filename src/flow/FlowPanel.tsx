import { useState } from 'react';
import { useI18n } from '../i18n/LocaleContext';
import { useOrderFlow, type FlowOpts } from '../hooks/useOrderFlow';
import { clock } from '../ui/format';
import { BookLadder } from './BookLadder';
import { Footprint } from './Footprint';
import { flowText } from './flowText';

const TFS: Array<[number, string]> = [[60_000, '1m'], [300_000, '5m'], [900_000, '15m'], [3_600_000, '1h']];
const GROUPS: Array<'auto' | number> = ['auto', 1, 2, 5, 10, 20, 50, 100];
const HOURS = [1, 2, 4, 8, 12];
const RATIOS = [2, 3, 4, 5];

/** Footprint, trade profile and order book of one perpetual, streamed from the local engine. */
export function FlowPanel({ symbol }: { symbol: string }) {
  const { lang } = useI18n();
  const t = flowText(lang);
  const [o, setO] = useState<FlowOpts>({ tf: 300_000, group: 'auto', bars: 16, ratio: 3 });
  const [hours, setHours] = useState(4);
  const { view, conn, reason, control, useHere } = useOrderFlow(symbol, o, hours);
  const st = view?.status;
  const rec = st?.recovery;
  const set = (p: Partial<FlowOpts>) => setO(prev => ({ ...prev, ...p }));

  const banner =
    conn === 'blocked' ? (
      <p className="fp-banner warn">{t.blocked} <button className="btn" onClick={useHere}>{t.useHere}</button></p>
    ) : conn === 'error' ? (
      <p className="fp-banner bad">{t.engineDown}</p>
    ) : conn === 'closed' ? (
      <p className="fp-banner bad">{reason ?? t.closed}</p>
    ) : conn === 'retrying' ? (
      <p className="fp-banner bad">{t.retrying}</p>
    ) : st?.stale ? (
      <p className="fp-banner bad">{t.stale}</p>
    ) : null;

  const dead = conn !== 'live' || !!st?.stale;
  const recText = !rec ? '' : rec.running ? t.recovering : rec.error ? t.recoveryError : rec.done ? t.recovered : t.recoveryStopped;

  return (
    <section className="flowpanel" aria-label={t.title}>
      <div className="fp-bar">
        <h3>{t.title}</h3>
        <label>{t.tf}
          <span className="seg">{TFS.map(([v, l]) => <button key={v} className={o.tf === v ? 'on' : ''} onClick={() => set({ tf: v })}>{l}</button>)}</span>
        </label>
        <label>{t.group}
          <select value={String(o.group)} onChange={e => set({ group: e.target.value === 'auto' ? 'auto' : Number(e.target.value) })}>
            {GROUPS.map(g => <option key={g} value={String(g)}>{g === 'auto' ? t.auto : `${g} ${t.ticks}`}</option>)}
          </select>
        </label>
        <label>{t.ratio}
          <select value={o.ratio} onChange={e => set({ ratio: Number(e.target.value) })}>
            {RATIOS.map(r => <option key={r} value={r}>{r}:1</option>)}
          </select>
        </label>
        <label>{t.hours}
          <select value={hours} onChange={e => setHours(Number(e.target.value))}>
            {HOURS.map(h => <option key={h} value={h}>{h} {t.hoursUnit}</option>)}
          </select>
        </label>
        <button className="btn" onClick={() => void control('recover', { hours })} disabled={conn !== 'live' || !!rec?.running}>{t.recover}</button>
        <button className="btn" onClick={() => void control('stop')} disabled={!rec?.running}>{t.stop}</button>
      </div>

      {banner}

      {st && (
        <p className={`fp-status ${dead ? 'dead' : ''}`}>
          <span className={`dot ${st.socket}`} />
          <b>{st.socket === 'open' ? t.socketOpen : st.socket === 'connecting' ? t.socketConnecting : t.socketClosed}</b>
          <span>{recText}{rec?.running && rec.oldest ? ` · ${clock(rec.oldest)}` : ''}</span>
          <span>{t.held}: {st.trades.toLocaleString()}{st.from ? ` ${t.since} ${clock(st.from)}` : ''}</span>
          <span>{t.coverage}: {(st.coverage * 100).toFixed(2)}% · {st.holes.length ? `${st.holes.length} ${t.holes}` : t.noHoles}</span>
          {rec?.error && <span className="bad">{rec.error}</span>}
        </p>
      )}

      {!view && conn === 'connecting' && <p className="fp-empty">{t.connecting}</p>}
      {view && !view.bars.length && <p className="fp-empty">{t.wait}</p>}
      {view && (
        <div className={`fp-grid ${dead ? 'dead' : ''}`}>
          <Footprint bars={view.bars} profile={view.profile} group={view.group} tickSize={view.tickSize} t={t} />
          <aside>
            <h4>{t.book}</h4>
            <BookLadder book={view.book} tickSize={view.tickSize} t={t} />
          </aside>
        </div>
      )}
      <p className="fp-hint">{t.hint}</p>
    </section>
  );
}
