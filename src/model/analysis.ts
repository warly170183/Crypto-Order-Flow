import type { Lang } from '../i18n/lang';
import type { Flow, FlowAsset, Side } from './flow';
import { compactUsd, price, signedPct } from '../ui/format';

export interface TrendBreakdown {
  moveScore: number;   // 0..100
  oiScore: number;     // 0..100
  checksScore: number; // 0..100
  shortScore: number;  // 0..100
}

export interface TrendIndex {
  /** 1..100 integer representing strength of bullish, bearish, or rangebound regime */
  score: number;
  regime: Side;
  breakdown: TrendBreakdown;
}

export type SetupAction = 'LONG' | 'SHORT' | 'WAIT';

export interface TradingOption {
  id: string;
  action: SetupAction;
  title: string;
  fitPct: number;
  entry: string;
  stop: string;
  target: string;
  rr: string;
  trigger: string;
  rationale: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function computeTrendIndex(a: FlowAsset, flow: Flow): TrendIndex {
  const shortAligned =
    a.change15mPct == null || Math.abs(a.change15mPct) < 0.01
      ? 0.5
      : a.side === 'bullish'
        ? a.change15mPct > 0
          ? 1
          : 0.1
        : a.side === 'bearish'
          ? a.change15mPct < 0
            ? 1
            : 0.1
          : Math.abs(a.change15mPct) <= flow.window.floor * 0.65
            ? 1
            : 0.25;

  if (a.side === 'rangebound') {
    const floor = Math.max(0.1, flow.window.floor);
    const compression = 1 - clamp(Math.abs(a.changePct) / floor, 0, 1);

    const lo = a.candles.length ? Math.min(...a.candles.map(c => c.l)) : a.price;
    const hi = a.candles.length ? Math.max(...a.candles.map(c => c.h)) : a.price;
    const spanPct = a.price > 0 ? ((hi - lo) / a.price) * 100 : 0;
    const tightRange = 1 - clamp(spanPct / (floor * 4), 0, 1);

    const oiCalm = a.oiChangePct == null ? 0.6 : 1 - clamp(Math.abs(a.oiChangePct) / 6, 0, 1);
    const raw = 0.45 * compression + 0.25 * tightRange + 0.15 * oiCalm + 0.15 * shortAligned;
    return {
      score: Math.round(clamp(raw * 100, 1, 100)),
      regime: 'rangebound',
      breakdown: {
        moveScore: Math.round(compression * 100),
        oiScore: Math.round(oiCalm * 100),
        checksScore: Math.round(tightRange * 100),
        shortScore: Math.round(shortAligned * 100),
      },
    };
  }

  const sameSide = flow[a.side];
  const maxAbs = Math.max(flow.window.floor * 2, ...sameSide.map(x => Math.abs(x.changePct)));
  const absMove = clamp(Math.abs(a.changePct) / maxAbs, 0, 1);
  const rankComponent = a.strength > 0 ? clamp(a.strength, 0, 1) : absMove;
  const moveScore = 0.55 * absMove + 0.45 * rankComponent;

  const oiAbs = a.oiChangePct != null ? clamp(Math.abs(a.oiChangePct) / 8, 0, 1) : 0.3;
  const oiScore = a.oiChangePct == null ? 0.35 : a.buildUp.fresh ? 0.45 + 0.55 * oiAbs : 0.2 + 0.25 * oiAbs;

  const checksScore = a.checksCounted > 0 ? a.checksHeld / a.checksCounted : 0.4;

  const raw = 0.40 * moveScore + 0.25 * oiScore + 0.25 * checksScore + 0.10 * shortAligned;
  return {
    score: Math.round(clamp(raw * 100, 1, 100)),
    regime: a.side,
    breakdown: {
      moveScore: Math.round(moveScore * 100),
      oiScore: Math.round(oiScore * 100),
      checksScore: Math.round(checksScore * 100),
      shortScore: Math.round(shortAligned * 100),
    },
  };
}

function swingBounds(a: FlowAsset) {
  const recent = a.candles.slice(-36);
  const swingLo = recent.length ? Math.min(...recent.map(c => c.l)) : a.price * 0.98;
  const swingHi = recent.length ? Math.max(...recent.map(c => c.h)) : a.price * 1.02;
  const sup = a.support?.price && a.support.price < a.price ? a.support.price : Math.min(swingLo, a.price * 0.985);
  const res = a.resistance?.price && a.resistance.price > a.price ? a.resistance.price : Math.max(swingHi, a.price * 1.015);
  const span = Math.max(res - sup, a.price * 0.015);
  return { sup, res, span };
}

function calcRr(entry: number, stop: number, target: number): string {
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  if (!(risk > 0) || !(reward > 0)) return '—';
  return `1 : ${(reward / risk).toFixed(1)}`;
}

export function buildTradingOptions(a: FlowAsset, flow: Flow, lang: Lang): TradingOption[] {
  const es = lang === 'es';
  const trend = computeTrendIndex(a, flow);
  const { sup, res, span } = swingBounds(a);
  const spot = a.price;
  const zoneLow = a.zone?.low ?? Math.max(sup, spot * 0.992);
  const zoneHigh = a.zone?.high ?? Math.min(res, spot * 1.008);
  const zoneMid = (zoneLow + zoneHigh) / 2;
  const checksPct = a.checksCounted > 0 ? Math.round((a.checksHeld / a.checksCounted) * 100) : 50;
  const takerText =
    a.takerBuyShare != null
      ? es
        ? `compras taker al ${(a.takerBuyShare * 100).toFixed(1)}%`
        : `taker buys at ${(a.takerBuyShare * 100).toFixed(1)}%`
      : es
        ? 'sin flujo taker reportado'
        : 'no taker flow reported';
  const oiText =
    a.oiChangePct != null
      ? es
        ? `OI ${signedPct(a.oiChangePct)} (${compactUsd(a.oiValue)})`
        : `OI ${signedPct(a.oiChangePct)} (${compactUsd(a.oiValue)})`
      : es
        ? 'sin historial OI'
        : 'no OI history';

  if (a.side === 'bullish') {
    const pbEntry = a.zone && zoneMid < spot ? zoneMid : Math.max(sup + span * 0.28, spot * 0.992);
    const pbStop = Math.min(sup * 0.994, pbEntry - span * 0.25);
    const pbTarget = res > pbEntry * 1.006 ? res : pbEntry + span * 0.75;
    const pbFit = clamp(Math.round(trend.score * 0.85 + (a.buildUp.fresh ? 14 : -8)), 25, 96);

    const brEntry = res;
    const brStop = Math.max(zoneMid, res - span * 0.28);
    const brTarget = res + span * 0.65;
    const brFit = clamp(Math.round(checksPct * 0.5 + (a.change15mPct != null && a.change15mPct > 0 ? 30 : 8)), 20, 92);

    const fadeEntry = res;
    const fadeStop = res * 1.012;
    const fadeTarget = zoneMid < res ? zoneMid : sup + span * 0.45;
    const fadeFit = clamp(
      Math.round((a.buildUp.fresh ? 22 : 52) + (a.change15mPct != null && a.change15mPct < 0 ? 22 : 0) + (a.funding != null && a.funding > 0.0003 ? 12 : 0)),
      18,
      88,
    );

    return [
      {
        id: 'bull-pullback',
        action: 'LONG',
        title: es ? 'Continuación alcista en retroceso' : 'Bullish pullback continuation',
        fitPct: pbFit,
        entry: a.zone ? `${price(zoneLow)} – ${price(zoneHigh)}` : price(pbEntry),
        stop: price(pbStop),
        target: price(pbTarget),
        rr: calcRr(pbEntry, pbStop, pbTarget),
        trigger: es
          ? 'Rebote con absorción sobre zona OI o soporte sin perder mínimos recientes.'
          : 'Bounce holding the 15m OI zone or support without losing recent lows.',
        rationale: es
          ? `${a.buildUp.fresh ? 'Acumulación larga con dinero nuevo' : 'Subida por cierre de cortos'}; ${oiText}, ${takerText} y ${a.checksHeld}/${a.checksCounted} checks.`
          : `${a.buildUp.fresh ? 'Fresh long build-up' : 'Short-covering move'}; ${oiText}, ${takerText}, ${a.checksHeld}/${a.checksCounted} checks.`,
      },
      {
        id: 'bull-breakout',
        action: 'LONG',
        title: es ? 'Ruptura de resistencia con volumen' : 'Resistance breakout with flow',
        fitPct: brFit,
        entry: `> ${price(brEntry)}`,
        stop: price(brStop),
        target: price(brTarget),
        rr: calcRr(brEntry, brStop, brTarget),
        trigger: es
          ? `Cierre de vela de 5m/15m sobre ${price(res)} con impulso 15m positivo.`
          : `5m/15m candle close above ${price(res)} with positive 15m momentum.`,
        rationale: es
          ? `Tendencia alcista al ${trend.score}% en ventana ${flow.window.label}; ideal si el flujo comprador supera el muro en ${price(res)}.`
          : `${trend.score}% bullish trend score on ${flow.window.label}; valid if buyers clear the overhead wall at ${price(res)}.`,
      },
      {
        id: 'bull-fade',
        action: 'SHORT',
        title: es ? 'Rechazo táctico en resistencia' : 'Tactical rejection at resistance',
        fitPct: fadeFit,
        entry: price(fadeEntry),
        stop: price(fadeStop),
        target: price(fadeTarget),
        rr: calcRr(fadeEntry, fadeStop, fadeTarget),
        trigger: es
          ? `Mecha de rechazo en ${price(res)} acompañada de giro negativo en 15m (${a.change15mPct != null ? signedPct(a.change15mPct) : '—'}).`
          : `Rejection wick at ${price(res)} paired with negative 15m turn (${a.change15mPct != null ? signedPct(a.change15mPct) : '—'}).`,
        rationale: es
          ? `${a.buildUp.fresh ? 'Solo cobertura contraria al impulso principal; usar tamaño reducido.' : 'Mayor probabilidad de pausa al tratarse de cierre de cortos y no apertura nueva.'}`
          : `${a.buildUp.fresh ? 'Counter-trend scalp against primary momentum; keep risk tight.' : 'Higher mean-reversion odds while move is driven by short covering.'}`,
      },
    ];
  }

  if (a.side === 'bearish') {
    const rallyEntry = a.zone && zoneMid > spot ? zoneMid : Math.min(res - span * 0.28, spot * 1.008);
    const rallyStop = Math.max(res * 1.006, rallyEntry + span * 0.25);
    const rallyTarget = sup < rallyEntry * 0.994 ? sup : rallyEntry - span * 0.75;
    const rallyFit = clamp(Math.round(trend.score * 0.85 + (a.buildUp.fresh ? 14 : -8)), 25, 96);

    const bdEntry = sup;
    const bdStop = Math.min(zoneMid, sup + span * 0.28);
    const bdTarget = Math.max(sup * 0.85, sup - span * 0.65);
    const bdFit = clamp(Math.round(checksPct * 0.5 + (a.change15mPct != null && a.change15mPct < 0 ? 30 : 8)), 20, 92);

    const bounceEntry = sup;
    const bounceStop = sup * 0.988;
    const bounceTarget = zoneMid > sup ? zoneMid : res - span * 0.45;
    const bounceFit = clamp(
      Math.round((a.buildUp.fresh ? 22 : 52) + (a.change15mPct != null && a.change15mPct > 0 ? 22 : 0) + (a.funding != null && a.funding < -0.0002 ? 12 : 0)),
      18,
      88,
    );

    return [
      {
        id: 'bear-rally',
        action: 'SHORT',
        title: es ? 'Continuación bajista en rebote' : 'Bearish rally continuation',
        fitPct: rallyFit,
        entry: a.zone ? `${price(zoneLow)} – ${price(zoneHigh)}` : price(rallyEntry),
        stop: price(rallyStop),
        target: price(rallyTarget),
        rr: calcRr(rallyEntry, rallyStop, rallyTarget),
        trigger: es
          ? 'Rebote débil hacia la zona OI 15m o resistencia sin recuperar volumen comprador.'
          : 'Weak bounce into the 15m OI zone or resistance without buyer absorption.',
        rationale: es
          ? `${a.buildUp.fresh ? 'Acumulación corta agresiva' : 'Liquidación de largos'}; ${oiText}, ${takerText} y ${a.checksHeld}/${a.checksCounted} checks.`
          : `${a.buildUp.fresh ? 'Aggressive short build-up' : 'Long unwinding'}; ${oiText}, ${takerText}, ${a.checksHeld}/${a.checksCounted} checks.`,
      },
      {
        id: 'bear-breakdown',
        action: 'SHORT',
        title: es ? 'Ruptura bajista de soporte' : 'Support breakdown continuation',
        fitPct: bdFit,
        entry: `< ${price(bdEntry)}`,
        stop: price(bdStop),
        target: price(bdTarget),
        rr: calcRr(bdEntry, bdStop, bdTarget),
        trigger: es
          ? `Pérdida confirmada de ${price(sup)} en velas de 5m/15m con impulso 15m a la baja.`
          : `Confirmed break below ${price(sup)} on 5m/15m closes with bearish 15m momentum.`,
        rationale: es
          ? `Fuerza bajista del ${trend.score}% en ${flow.window.label}; la pérdida del soporte en ${price(sup)} libera tramo hacia abajo.`
          : `${trend.score}% bearish trend score on ${flow.window.label}; losing support at ${price(sup)} opens downside liquidity.`,
      },
      {
        id: 'bear-bounce',
        action: 'LONG',
        title: es ? 'Rebote técnico sobre soporte' : 'Technical bounce off support',
        fitPct: bounceFit,
        entry: price(bounceEntry),
        stop: price(bounceStop),
        target: price(bounceTarget),
        rr: calcRr(bounceEntry, bounceStop, bounceTarget),
        trigger: es
          ? `Defensa clara de ${price(sup)} con giro positivo en 15m (${a.change15mPct != null ? signedPct(a.change15mPct) : '—'}).`
          : `Clear defense at ${price(sup)} with positive 15m turn (${a.change15mPct != null ? signedPct(a.change15mPct) : '—'}).`,
        rationale: es
          ? `${a.buildUp.fresh ? 'Operación contraria a la tendencia bajista; exigir confirmación rápida en 15m.' : 'Tras liquidación de largos puede producirse rebote hacia el punto medio.'}`
          : `${a.buildUp.fresh ? 'Counter-trend setup against active shorts; require 15m confirmation.' : 'Post-unwinding mean reversion bounce toward the zone midpoint.'}`,
      },
    ];
  }

  // Rangebound
  const mid = (sup + res) / 2;
  const lowStop = sup * 0.992;
  const highStop = res * 1.008;
  const rangeLongFit = clamp(Math.round(trend.score * 0.65 + (a.change15mPct != null && a.change15mPct > 0 ? 18 : 6)), 30, 90);
  const rangeShortFit = clamp(Math.round(trend.score * 0.65 + (a.change15mPct != null && a.change15mPct < 0 ? 18 : 6)), 30, 90);
  const waitFit = clamp(Math.round(trend.score * 0.8), 35, 92);

  return [
    {
      id: 'range-long',
      action: 'LONG',
      title: es ? 'Largo en piso del rango' : 'Range support long',
      fitPct: rangeLongFit,
      entry: price(sup),
      stop: price(lowStop),
      target: price(mid + span * 0.35),
      rr: calcRr(sup, lowStop, mid + span * 0.35),
      trigger: es
        ? `Testeo de soporte en ${price(sup)} con velas de rechazo inferior y 15m girando al alza.`
        : `Test of support near ${price(sup)} with lower wicks and 15m turning positive.`,
      rationale: es
        ? `Activo consolidado (${trend.score}% en rango, ${signedPct(a.changePct)} en ${flow.window.label}); favorece compras en extremos bajos.`
        : `Consolidating asset (${trend.score}% range strength, ${signedPct(a.changePct)} in ${flow.window.label}); favors buying range lows.`,
    },
    {
      id: 'range-short',
      action: 'SHORT',
      title: es ? 'Corto en techo del rango' : 'Range resistance short',
      fitPct: rangeShortFit,
      entry: price(res),
      stop: price(highStop),
      target: price(mid - span * 0.35),
      rr: calcRr(res, highStop, mid - span * 0.35),
      trigger: es
        ? `Fallo al superar ${price(res)} acompañado de presión vendedora en 15m.`
        : `Failed push above ${price(res)} accompanied by 15m selling pressure.`,
      rationale: es
        ? `Mientras ${oiText} permanezca contenido dentro de ±${flow.window.floor}%, los techos tienden a revertir hacia ${price(mid)}.`
        : `While ${oiText} stays contained within ±${flow.window.floor}%, range highs tend to fade back toward ${price(mid)}.`,
    },
    {
      id: 'range-break',
      action: 'WAIT',
      title: es ? 'Esperar ruptura con expansión de OI' : 'Wait for OI breakout expansion',
      fitPct: waitFit,
      entry: `> ${price(res)} / < ${price(sup)}`,
      stop: price(mid),
      target: `${price(res + span * 0.5)} / ${price(sup - span * 0.5)}`,
      rr: '1 : 2.0',
      trigger: es
        ? `Salida confirmada fuera de [${price(sup)} – ${price(res)}] con incremento neto de OI > +1%.`
        : `Confirmed break outside [${price(sup)} – ${price(res)}] with net OI expansion > +1%.`,
      rationale: es
        ? 'Evita ruido lateral en el centro del canal hasta que el mercado defina dirección con dinero nuevo.'
        : 'Avoids mid-range chop until new open interest confirms directional expansion.',
    },
  ];
}
