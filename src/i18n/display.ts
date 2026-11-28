import type { Check, Flow, FlowAsset, WindowId } from '../model/flow';
import { windowDef } from '../model/flow';
import { SHORT_BUILDUP } from '../ui/format';
import type { Lang } from './lang';
import type { Messages } from './messages';

export function pick(english: string, translated: string | undefined, lang: Lang): string {
  return lang === 'es' ? (translated || english) : english;
}

export function sectorName(id: string, fallback: string, m: Messages, lang: Lang): string {
  if (lang !== 'es') return fallback;
  return m.sectors[id] ?? fallback;
}

export function buildUpText(code: string, english: string, variant: 'short' | 'full', m: Messages, lang: Lang): string {
  if (lang !== 'es') return variant === 'short' ? (SHORT_BUILDUP[code] ?? english) : english;
  const table = variant === 'short' ? m.buildUp.short : m.buildUp.full;
  return table[code as keyof typeof table] ?? english;
}

export function namedSource(source: string, m: Messages, lang: Lang): string {
  if (lang !== 'es') return source;
  return m.sources[source] ?? source;
}

export function namedNote(note: string | undefined, m: Messages, lang: Lang): string | undefined {
  if (!note || lang !== 'es') return note;
  return m.notes[note] ?? note;
}

export function explainReason(reason: string, m: Messages, lang: Lang): string {
  const trimmed = reason.replace(/\.+$/, '');
  if (lang !== 'es') return trimmed;
  if (m.reasons[trimmed]) return m.reasons[trimmed];
  if (trimmed.startsWith('the exchanges are not reachable from this network')) {
    const inner = trimmed.slice('the exchanges are not reachable from this network'.length).trim().replace(/^\(/, '').replace(/\)$/, '');
    return inner ? `no se pudo conectar con los exchanges desde esta red (${inner})` : 'no se pudo conectar con los exchanges desde esta red';
  }
  return trimmed;
}

const CONFIRM_ES: Record<WindowId, string> = {
  '1h': 'la última hora',
  '15m': 'los últimos 15 minutos',
  '24h': 'las últimas 24 horas',
  '4h': 'las últimas 4 horas',
};

function stripTail(note: string, tail: string): string | null {
  const mark = ` ${tail}`;
  return note.endsWith(mark) ? note.slice(0, note.length - mark.length) : null;
}

export function displayCheck(c: Check, a: FlowAsset, flow: Flow, m: Messages, lang: Lang): { label: string; note: string } {
  if (lang !== 'es') return { label: c.label, note: c.note };
  const dir = a.side === 'bearish' || (a.side === 'rangebound' && a.changePct < 0) ? 'bearish' : 'bullish';
  const esScope = (id: WindowId) => m.windows[id]?.scope ?? windowDef(id).scope;
  if (c.id === 'fresh') {
    const label = 'Nuevas posiciones con el movimiento';
    if (c.note === 'no open interest history from the venue') return { label, note: 'este exchange no reporta historial de open interest' };
    const match = c.note.match(/^open interest (.+) with price (.+)$/);
    return { label, note: match ? `open interest ${match[1]} con precio ${match[2]}` : c.note };
  }
  if (c.id === 'confirm') {
    const label = `Confirma ${CONFIRM_ES[flow.window.confirm] ?? flow.window.confirm}`;
    if (c.note === 'not enough bars yet') return { label, note: 'aún no hay suficientes velas' };
    const head = stripTail(c.note, windowDef(flow.window.confirm).scope);
    return { label, note: head == null ? c.note : `${head} ${esScope(flow.window.confirm)}` };
  }
  if (c.id === 'flow') {
    const label = dir === 'bullish' ? 'Lideran compradores agresivos' : 'Lideran vendedores agresivos';
    if (c.note === 'this venue does not report taker volume') return { label, note: 'este exchange no reporta volumen taker' };
    const match = c.note.match(/^(.+) of volume was market buys$/);
    return { label, note: match ? `${match[1]} del volumen fueron compras a mercado` : c.note };
  }
  if (c.id === 'market') {
    const bench = c.label.endsWith(' moves the same way') ? c.label.slice(0, -' moves the same way'.length) : (flow.benchmark?.symbol ?? '');
    const label = `${bench} va en la misma dirección`;
    if (c.note === 'this is the benchmark') return { label, note: 'este activo es la referencia' };
    const missing = c.note.match(/^(.+) is not on the board$/);
    if (missing) return { label, note: `${missing[1]} no está en el tablero` };
    const head = stripTail(c.note, flow.window.scope);
    return { label, note: head == null ? c.note : `${head} ${esScope(flow.window.id)}` };
  }
  if (c.id === 'sector') {
    const label = 'El sector acompaña';
    if (c.note === 'too few names in the sector to say') return { label, note: 'muy pocos activos en el sector para confirmarlo' };
    const match = c.note.match(/^(.+) median (.+)$/);
    const name = sectorName(a.sector, a.sectorLabel, m, lang);
    return { label, note: match ? `mediana de ${name} ${match[2]}` : c.note };
  }
  return { label: c.label, note: c.note };
}
