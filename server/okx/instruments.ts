import type { OkxClient } from './http';

export interface Instrument {
  instId: string;
  /** Size of one contract in the base currency. */
  ctVal: number;
  ctMult: number;
  tickSz: number;
}

/** Contract size and tick size for one perpetual. Everything downstream works in the base currency. */
export async function fetchInstrument(okx: OkxClient, instId: string): Promise<Instrument> {
  const [row] = await okx.get<{ instId: string; ctVal: string; ctMult: string; ctValCcy: string; tickSz: string; ctType: string }>(
    '/public/instruments',
    { instType: 'SWAP', instId },
  );
  if (!row) throw new Error(`OKX does not list ${instId}`);
  const ctVal = Number(row.ctVal);
  const ctMult = Number(row.ctMult);
  const tickSz = Number(row.tickSz);
  if (!(ctVal > 0) || !(ctMult > 0) || !(tickSz > 0)) throw new Error(`OKX gave no usable contract size for ${instId}`);
  return { instId, ctVal, ctMult, tickSz };
}

/** Contracts (OKX `sz`) to base currency. */
export const baseQty = (inst: Instrument, sz: number) => sz * inst.ctVal * inst.ctMult;
