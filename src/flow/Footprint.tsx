import { useEffect, useRef, useState } from 'react';
import type { FpBar, TradeProfile } from '../data/flowTypes';
import { decimalsOf } from '../model/footprint';
import { clock } from '../ui/format';
import { MONO } from '../ui/palette';
import { usePalette } from '../ui/usePalette';
import type { FlowText } from './flowText';

const COL_MIN = 58;
const COL_MAX = 120;
const AXIS = 62;
const ROW = 15;
const HEAD = 20;
const PROFILE = 120;
const FOOT = 112;

function qty(v: number): string {
  if (v === 0) return '·';
  const a = Math.abs(v);
  if (a >= 1000) return `${(v / 1000).toFixed(1)}k`;
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(3);
}

interface Props {
  bars: FpBar[];
  profile: TradeProfile | null;
  group: number;
  tickSize: number;
  t: FlowText;
}

/** The footprint: one column per candle, one row per price level, with the trade profile alongside. */
export function Footprint({ bars, profile, group, tickSize, t }: Props) {
  const pal = usePalette();
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(900);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    setRoom(el.clientWidth);
    return () => ro.disconnect();
  }, [bars.length > 0]);
  const COL = Math.max(COL_MIN, Math.min(COL_MAX, Math.floor((room - AXIS - PROFILE - 24) / Math.max(1, bars.length))));
  if (!bars.length) return <div ref={box}><p className="fp-empty">{t.none}</p></div>;

  const dec = decimalsOf(tickSize);
  let lo = Infinity;
  let hi = -Infinity;
  let maxCell = 0;
  for (const b of bars) {
    for (const c of b.cells) {
      if (c.p < lo) lo = c.p;
      if (c.p > hi) hi = c.p;
      maxCell = Math.max(maxCell, c.buy, c.sell);
    }
  }
  if (!Number.isFinite(lo)) return <div ref={box}><p className="fp-empty">{t.none}</p></div>;
  const rows = Math.round((hi - lo) / group) + 1;
  const y = (p: number) => HEAD + Math.round((hi - p) / group) * ROW;
  const plotW = bars.length * COL;
  const width = AXIS + plotW + PROFILE + 12;
  const top = HEAD + rows * ROW;
  const height = top + FOOT;
  const maxDelta = Math.max(1e-12, ...bars.map(b => Math.abs(b.delta)));
  const cvds = bars.map(b => b.cvd);
  const cMin = Math.min(...cvds, 0);
  const cMax = Math.max(...cvds, 0);
  const cy = (v: number) => top + 66 + 36 - ((v - cMin) / Math.max(1e-12, cMax - cMin)) * 36;
  const sq = (v: number) => Math.sqrt(v / (maxCell || 1));
  const maxProf = Math.max(1e-12, ...(profile?.levels.map(l => l.buy + l.sell) ?? [0]));
  const label = (p: number) => p.toFixed(dec);

  return (
    <div className="fp-wrap" ref={box}>
      <svg width={width} height={height} className="fp" role="img" aria-label={t.title} fontFamily={MONO}>
        <defs>
          <pattern id="fp-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke={pal.muted} strokeWidth="2" strokeOpacity="0.35" />
          </pattern>
        </defs>

        {/* price axis */}
        {Array.from({ length: rows }, (_, i) => {
          const p = hi - i * group;
          const every = rows > 60 ? 4 : rows > 30 ? 2 : 1;
          return (
            <g key={i}>
              <line x1={AXIS} x2={AXIS + plotW} y1={HEAD + i * ROW} y2={HEAD + i * ROW} stroke={pal.grid} strokeWidth="1" />
              {i % every === 0 && (
                <text x={AXIS - 6} y={HEAD + i * ROW + ROW - 4} textAnchor="end" fontSize="10" fill={pal.muted}>{label(p)}</text>
              )}
            </g>
          );
        })}

        {bars.map((b, i) => {
          const x = AXIS + i * COL;
          const up = b.c >= b.o;
          const tone = up ? pal.bull : pal.bear;
          return (
            <g key={b.t}>
              <text x={x + COL / 2} y={13} textAnchor="middle" fontSize="10" fill={b.open ? pal.ink : pal.muted} fontWeight={b.open ? 700 : 400}>
                {clock(b.t)}
              </text>
              {/* candle: wick and body on the left edge of the column */}
              <line x1={x + 3} x2={x + 3} y1={y(b.h)} y2={y(b.l) + ROW} stroke={tone} strokeWidth="1" />
              <rect x={x + 1} width={4} y={Math.min(y(b.o), y(b.c))} height={Math.max(2, Math.abs(y(b.o) - y(b.c)) + ROW)} fill={tone} fillOpacity="0.9" />
              {b.cells.map(c => {
                const yy = y(c.p);
                const half = (COL - 8) / 2;
                const x0 = x + 7;
                return (
                  <g key={c.p}>
                    <rect x={x0} y={yy} width={half} height={ROW - 1} fill={pal.bear} fillOpacity={c.sell ? 0.08 + 0.5 * sq(c.sell) : 0} stroke={c.is ? pal.bear : 'none'} strokeWidth="1.4" />
                    <rect x={x0 + half} y={yy} width={half} height={ROW - 1} fill={pal.bull} fillOpacity={c.buy ? 0.08 + 0.5 * sq(c.buy) : 0} stroke={c.ib ? pal.bull : 'none'} strokeWidth="1.4" />
                    <text x={x0 + half - 3} y={yy + ROW - 4} textAnchor="end" fontSize="9.5" fill={c.is ? pal.bearInk : pal.ink2} fontWeight={c.is ? 800 : 400}>{qty(c.sell)}</text>
                    <text x={x0 + half + 3} y={yy + ROW - 4} fontSize="9.5" fill={c.ib ? pal.bullInk : pal.ink2} fontWeight={c.ib ? 800 : 400}>{qty(c.buy)}</text>
                    {c.p === b.poc && <rect x={x0} y={yy} width={COL - 8} height={ROW - 1} fill="none" stroke={pal.ink} strokeWidth="1.2" />}
                  </g>
                );
              })}
              {b.gap && (
                <g>
                  <title>{t.gap}</title>
                  <rect x={x} y={HEAD} width={COL} height={rows * ROW} fill="url(#fp-hatch)" />
                </g>
              )}
              {b.open && <rect x={x + 0.5} y={HEAD} width={COL - 1} height={rows * ROW} fill="none" stroke={pal.ink} strokeOpacity="0.5" strokeDasharray="3 3" />}

              {/* below: delta, volume, cumulative delta */}
              <rect
                x={x + 8}
                width={COL - 16}
                y={b.delta >= 0 ? top + 6 + 20 - (Math.abs(b.delta) / maxDelta) * 20 : top + 6 + 20}
                height={Math.max(1, (Math.abs(b.delta) / maxDelta) * 20)}
                fill={b.delta >= 0 ? pal.bull : pal.bear}
                fillOpacity="0.85"
              />
              <text x={x + COL / 2} y={top + 56} textAnchor="middle" fontSize="9.5" fill={b.delta >= 0 ? pal.bullInk : pal.bearInk} fontWeight="700">{b.delta >= 0 ? '+' : '−'}{qty(Math.abs(b.delta))}</text>
              <text x={x + COL / 2} y={top + 67} textAnchor="middle" fontSize="9" fill={pal.muted}>{qty(b.vol)}</text>
            </g>
          );
        })}

        {/* CVD line */}
        <polyline
          fill="none"
          stroke={pal.ink}
          strokeWidth="1.5"
          points={bars.map((b, i) => `${AXIS + i * COL + COL / 2},${cy(b.cvd)}`).join(' ')}
        />
        <line x1={AXIS} x2={AXIS + plotW} y1={cy(0)} y2={cy(0)} stroke={pal.line} strokeDasharray="2 3" />
        <text x={AXIS - 6} y={top + 20} textAnchor="end" fontSize="9.5" fill={pal.muted}>{t.delta}</text>
        <text x={AXIS - 6} y={top + 67} textAnchor="end" fontSize="9.5" fill={pal.muted}>{t.vol}</text>
        <text x={AXIS - 6} y={top + 98} textAnchor="end" fontSize="9.5" fill={pal.muted}>{t.cvd}</text>

        {/* trade profile */}
        {profile && (
          <g transform={`translate(${AXIS + plotW + 10},0)`}>
            <text x="0" y="13" fontSize="10" fill={pal.muted}>{t.profile}</text>
            {profile.levels.filter(l => l.p >= lo - 1e-9 && l.p <= hi + 1e-9).map(l => {
              const w = ((l.buy + l.sell) / maxProf) * (PROFILE - 14);
              const wb = w * (l.buy / Math.max(1e-12, l.buy + l.sell));
              const inVa = l.p >= profile.val - 1e-9 && l.p <= profile.vah + 1e-9;
              return (
                <g key={l.p} opacity={inVa ? 1 : 0.45}>
                  <rect x="0" y={y(l.p) + 1} width={wb} height={ROW - 3} fill={pal.bull} />
                  <rect x={wb} y={y(l.p) + 1} width={w - wb} height={ROW - 3} fill={pal.bear} />
                </g>
              );
            })}
          </g>
        )}
        {profile && [['poc', profile.poc, pal.ink, ''], ['vah', profile.vah, pal.muted, '4 3'], ['val', profile.val, pal.muted, '4 3']].map(([k, p, color, dash]) =>
          (p as number) >= lo - 1e-9 && (p as number) <= hi + 1e-9 ? (
            <g key={k as string}>
              <line x1={AXIS} x2={AXIS + plotW + PROFILE} y1={y(p as number) + ROW / 2} y2={y(p as number) + ROW / 2} stroke={color as string} strokeOpacity={k === 'poc' ? 0.55 : 0.4} strokeDasharray={dash as string} />
              <text x={AXIS + plotW + PROFILE + 2} y={y(p as number) + ROW / 2 + 3} fontSize="9" fill={pal.muted} textAnchor="end" dx={-2}>{t[k as 'poc']}</text>
            </g>
          ) : null,
        )}
      </svg>
      {rows > 70 && <p className="fp-note">{t.bigGroup}</p>}
    </div>
  );
}
