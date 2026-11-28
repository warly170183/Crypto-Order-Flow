import type { Candle } from '../data/types';
import type { Level } from './flow';

export interface VolumeBin {
  index: number;
  low: number;
  high: number;
  mid: number;
  upVol: number;
  downVol: number;
  totalVol: number;
  pctOfMax: number;
  pctOfTotal: number;
  isPoc: boolean;
  inVa: boolean;
  isHvn: boolean;
}

export interface VolumeProfileData {
  lo: number;
  hi: number;
  step: number;
  totalVol: number;
  pocPrice: number;
  pocIndex: number;
  valPrice: number;
  vahPrice: number;
  bins: VolumeBin[];
  hvnPrices: number[];
}

/**
 * Distributes dollar volume across price buckets [lo..hi] overlapped by each candle [l..h],
 * then derives POC (Point of Control), 70% Value Area (VAL/VAH), and High Volume Nodes (HVN).
 */
export function buildVolumeProfile(candles: Candle[], binCount = 26): VolumeProfileData | null {
  if (candles.length < 4) return null;

  let lo = Infinity;
  let hi = -Infinity;
  for (const c of candles) {
    if (c.l < lo) lo = c.l;
    if (c.h > hi) hi = c.h;
  }
  if (!(hi > lo) || !Number.isFinite(lo) || !Number.isFinite(hi)) return null;

  const step = (hi - lo) / binCount;
  const up = new Array<number>(binCount).fill(0);
  const dn = new Array<number>(binCount).fill(0);

  for (const c of candles) {
    const typical = (c.h + c.l + c.c) / 3;
    const dollarVol = Math.max(0, c.v * typical);
    if (dollarVol === 0) continue;
    const isUp = c.c >= c.o;
    const targetArr = isUp ? up : dn;

    const b0 = Math.max(0, Math.min(binCount - 1, Math.floor((c.l - lo) / step)));
    const b1 = Math.max(b0, Math.min(binCount - 1, Math.floor((c.h - lo) / step)));

    if (b0 === b1) {
      targetArr[b0] += dollarVol;
    } else {
      const span = Math.max(1e-9, c.h - c.l);
      for (let b = b0; b <= b1; b++) {
        const binLo = lo + b * step;
        const binHi = binLo + step;
        const overlap = Math.max(0, Math.min(c.h, binHi) - Math.max(c.l, binLo));
        targetArr[b] += dollarVol * (overlap / span);
      }
    }
  }

  const totals = up.map((v, i) => v + dn[i]);
  const totalVol = totals.reduce((a, b) => a + b, 0);
  if (!(totalVol > 0)) return null;

  let pocIndex = 0;
  let maxVol = totals[0];
  for (let i = 1; i < binCount; i++) {
    if (totals[i] > maxVol) {
      maxVol = totals[i];
      pocIndex = i;
    }
  }

  // Standard 70% Value Area expansion outwards from POC
  const inVa = new Array<boolean>(binCount).fill(false);
  inVa[pocIndex] = true;
  let vaVol = totals[pocIndex];
  let left = pocIndex - 1;
  let right = pocIndex + 1;
  const targetVa = totalVol * 0.7;

  while (vaVol < targetVa && (left >= 0 || right < binCount)) {
    const lv = left >= 0 ? totals[left] : -1;
    const rv = right < binCount ? totals[right] : -1;
    if (rv > lv) {
      inVa[right] = true;
      vaVol += Math.max(0, rv);
      right++;
    } else {
      inVa[left] = true;
      vaVol += Math.max(0, lv);
      left--;
    }
  }

  const vaIndices = inVa.map((v, i) => (v ? i : -1)).filter(i => i >= 0);
  const valIndex = Math.min(...vaIndices);
  const vahIndex = Math.max(...vaIndices);

  const hvnPrices: number[] = [];
  const bins: VolumeBin[] = totals.map((tot, i) => {
    const binLo = lo + i * step;
    const binHi = binLo + step;
    const mid = (binLo + binHi) / 2;
    const prev = totals[i - 1] ?? 0;
    const next = totals[i + 1] ?? 0;
    const isHvn = tot >= maxVol * 0.55 && tot >= prev && tot >= next;
    if (isHvn) hvnPrices.push(mid);
    return {
      index: i,
      low: binLo,
      high: binHi,
      mid,
      upVol: up[i],
      downVol: dn[i],
      totalVol: tot,
      pctOfMax: maxVol > 0 ? (tot / maxVol) * 100 : 0,
      pctOfTotal: (tot / totalVol) * 100,
      isPoc: i === pocIndex,
      inVa: inVa[i],
      isHvn,
    };
  });

  return {
    lo,
    hi,
    step,
    totalVol,
    pocIndex,
    pocPrice: lo + (pocIndex + 0.5) * step,
    valPrice: lo + valIndex * step,
    vahPrice: lo + (vahIndex + 1) * step,
    bins,
    hvnPrices,
  };
}

export function describeBinRole(
  bin: VolumeBin,
  support?: Level | null,
  resistance?: Level | null,
): 'poc' | 'sup' | 'res' | 'hvn' | 'va' | 'lvn' {
  if (bin.isPoc) return 'poc';
  if (support && support.price >= bin.low && support.price <= bin.high) return 'sup';
  if (resistance && resistance.price >= bin.low && resistance.price <= bin.high) return 'res';
  if (bin.isHvn) return 'hvn';
  if (bin.inVa) return 'va';
  return 'lvn';
}
