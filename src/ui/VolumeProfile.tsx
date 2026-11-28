import { useMemo, useState } from 'react';
import type { Candle } from '../data/types';
import { useI18n } from '../i18n/LocaleContext';
import type { Level } from '../model/flow';
import { buildVolumeProfile, describeBinRole, type VolumeBin } from '../model/volumeProfile';
import { compactUsd, price } from './format';
import { MONO } from './palette';
import { usePalette } from './usePalette';

interface Props {
  candles: Candle[];
  spotPrice: number;
  support?: Level | null;
  resistance?: Level | null;
  bins?: number;
  height?: number;
  compact?: boolean;
}

export function VolumeProfileIndicator({
  candles,
  spotPrice,
  support,
  resistance,
  bins: binCount = 26,
  height = 112,
  compact = false,
}: Props) {
  const { m } = useI18n();
  const pal = usePalette();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const profile = useMemo(() => buildVolumeProfile(candles, binCount), [candles, binCount]);

  if (!profile) return null;

  const activeBin: VolumeBin | null = hoveredIdx != null ? profile.bins[hoveredIdx] ?? null : null;
  const activeRole = activeBin ? describeBinRole(activeBin, support, resistance) : null;

  const roleText =
    activeRole === 'poc'
      ? m.vpRolePoc
      : activeRole === 'sup'
        ? m.vpRoleSup
        : activeRole === 'res'
          ? m.vpRoleRes
          : activeRole === 'hvn'
            ? m.vpRoleHvn
            : activeRole === 'va'
              ? m.vpRoleVa
              : activeRole === 'lvn'
                ? m.vpRoleLvn
                : '';

  const W = 680;
  const padL = 8;
  const padR = 8;
  const padT = 18;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = height - padT - padB;
  const stepX = plotW / profile.bins.length;
  const barW = Math.max(4, stepX - 2.2);

  const xOfPrice = (p: number) => {
    const ratio = (p - profile.lo) / Math.max(1e-9, profile.hi - profile.lo);
    return padL + Math.max(0, Math.min(1, ratio)) * plotW;
  };

  const valX = xOfPrice(profile.valPrice);
  const vahX = xOfPrice(profile.vahPrice);
  const pocX = xOfPrice(profile.pocPrice);
  const spotX = xOfPrice(spotPrice);
  const supX = support && support.price >= profile.lo && support.price <= profile.hi ? xOfPrice(support.price) : null;
  const resX = resistance && resistance.price >= profile.lo && resistance.price <= profile.hi ? xOfPrice(resistance.price) : null;

  return (
    <div className={`vp-wrap${compact ? ' compact' : ''}`}>
      <div className="vp-head">
        <div className="vp-title">
          <span>{m.vpTitle}</span>
          <span className="vp-sub">{m.vpSubtitle}</span>
        </div>
        <div className="vp-metrics mono">
          <span>
            {m.vpPoc}: <b>{price(profile.pocPrice)}</b>
          </span>
          <span>
            {m.vpVa}: <b>{price(profile.valPrice)} – {price(profile.vahPrice)}</b>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="vp-svg"
        role="img"
        aria-label={m.vpTitle}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {/* 70% Value Area shaded band */}
        <rect
          x={valX}
          y={padT}
          width={Math.max(2, vahX - valX)}
          height={plotH}
          fill={pal.ink}
          fillOpacity={0.055}
          rx={3}
        />

        {/* Baseline */}
        <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke={pal.line} strokeWidth={1} />

        {/* Price-bucket density columns (stacked Buy upVol + Sell downVol) */}
        {profile.bins.map((b, i) => {
          const x = padL + i * stepX + (stepX - barW) / 2;
          const totalH = Math.max(2, (b.pctOfMax / 100) * (plotH - 4));
          const buyFrac = b.totalVol > 0 ? b.upVol / b.totalVol : 0.5;
          const buyH = totalH * buyFrac;
          const sellH = totalH - buyH;
          const yTop = padT + plotH - totalH;
          const isHot = hoveredIdx === i;
          const baseOpacity = b.isPoc ? 0.96 : b.inVa ? 0.78 : 0.42;

          return (
            <g
              key={b.index}
              style={{ cursor: 'crosshair' }}
              onMouseEnter={() => setHoveredIdx(i)}
              onClick={() => setHoveredIdx(prev => (prev === i ? null : i))}
            >
              {/* Invisible full-height hit area */}
              <rect x={padL + i * stepX} y={padT} width={stepX} height={plotH} fill="transparent" />

              {/* Sell density (top segment) */}
              {sellH > 0.5 && (
                <rect
                  x={x}
                  y={yTop}
                  width={barW}
                  height={sellH}
                  rx={1.5}
                  fill={pal.bearLine}
                  fillOpacity={isHot ? 1 : baseOpacity}
                />
              )}

              {/* Buy density (bottom segment) */}
              {buyH > 0.5 && (
                <rect
                  x={x}
                  y={yTop + sellH}
                  width={barW}
                  height={buyH}
                  rx={1.5}
                  fill={pal.bullLine}
                  fillOpacity={isHot ? 1 : baseOpacity}
                />
              )}

              {/* POC peak outline */}
              {(b.isPoc || isHot) && (
                <rect
                  x={x - 0.5}
                  y={yTop - 0.5}
                  width={barW + 1}
                  height={totalH + 1}
                  rx={2}
                  fill="none"
                  stroke={pal.ink}
                  strokeWidth={isHot ? 1.5 : 1.1}
                />
              )}
            </g>
          );
        })}

        {/* Vertical Reference Markers: Support, Resistance, POC, Spot */}
        {supX != null && (
          <g pointerEvents="none">
            <line x1={supX} y1={padT} x2={supX} y2={padT + plotH} stroke={pal.bullLine} strokeWidth={1.4} strokeDasharray="3 3" />
            <text x={supX} y={padT - 5} textAnchor="middle" fill={pal.bullInk} fontSize={9.5} fontWeight={700} fontFamily={MONO}>
              S
            </text>
          </g>
        )}

        {resX != null && (
          <g pointerEvents="none">
            <line x1={resX} y1={padT} x2={resX} y2={padT + plotH} stroke={pal.bearLine} strokeWidth={1.4} strokeDasharray="3 3" />
            <text x={resX} y={padT - 5} textAnchor="middle" fill={pal.bearInk} fontSize={9.5} fontWeight={700} fontFamily={MONO}>
              R
            </text>
          </g>
        )}

        <g pointerEvents="none">
          <line x1={pocX} y1={padT} x2={pocX} y2={padT + plotH} stroke={pal.ink} strokeWidth={1.3} strokeDasharray="2 2" opacity={0.7} />
          <text x={pocX} y={padT - 5} textAnchor="middle" fill={pal.ink} fontSize={9.5} fontWeight={800} fontFamily={MONO}>
            POC
          </text>
        </g>

        <g pointerEvents="none">
          <line x1={spotX} y1={padT} x2={spotX} y2={padT + plotH} stroke={pal.bench} strokeWidth={1.8} />
          <circle cx={spotX} cy={padT + plotH} r={3} fill={pal.bench} />
        </g>

        {/* Bottom Price Axis */}
        <g fill={pal.muted} fontSize={9.5} fontFamily={MONO}>
          <text x={padL} y={height - 4} textAnchor="start">
            {price(profile.lo)}
          </text>
          <text x={spotX} y={height - 4} textAnchor="middle" fill={pal.ink} fontWeight={700}>
            {m.vpSpot} {price(spotPrice)}
          </text>
          <text x={padL + plotW} y={height - 4} textAnchor="end">
            {price(profile.hi)}
          </text>
        </g>
      </svg>

      <div className="vp-foot">
        {activeBin ? (
          <div className="vp-inspector mono">
            <span>
              <b>{price(activeBin.low)} – {price(activeBin.high)}</b>
            </span>
            <span>
              {m.vpDensity}: <b>{activeBin.pctOfTotal.toFixed(1)}%</b> ({compactUsd(activeBin.totalVol)})
            </span>
            <span className="bull">
              {m.vpBuy} {activeBin.totalVol > 0 ? ((activeBin.upVol / activeBin.totalVol) * 100).toFixed(0) : 50}%
            </span>
            <span className="bear">
              {m.vpSell} {activeBin.totalVol > 0 ? ((activeBin.downVol / activeBin.totalVol) * 100).toFixed(0) : 50}%
            </span>
            {roleText && <span className="vp-role">{roleText}</span>}
          </div>
        ) : (
          <div className="vp-legend">
            <span><i className="sw sup" />{m.vpBuy} / S</span>
            <span><i className="sw res" />{m.vpSell} / R</span>
            <span><i className="sw zone" />{m.vpVa}</span>
            <span className="vp-hint">{m.vpHoverHint}</span>
          </div>
        )}
      </div>
    </div>
  );
}
