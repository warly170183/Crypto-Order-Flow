import type { BookView } from '../data/flowTypes';
import { decimalsOf } from '../model/footprint';
import { usePalette } from '../ui/usePalette';
import type { FlowText } from './flowText';

const q = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v >= 10 ? v.toFixed(1) : v.toFixed(2));

export function BookLadder({ book, tickSize, t }: { book: BookView | null; tickSize: number; t: FlowText }) {
  const pal = usePalette();
  const dec = decimalsOf(tickSize);
  if (!book || book.state !== 'live') {
    return <p className="fp-empty">{book?.state === 'resync' ? t.bookResync : t.bookOff}</p>;
  }
  const max = Math.max(1e-12, book.asks[book.asks.length - 1]?.cum ?? 0, book.bids[book.bids.length - 1]?.cum ?? 0);
  const asks = [...book.asks].reverse();
  const row = (side: 'ask' | 'bid') => (l: { p: number; q: number; cum: number }) => (
    <div className={`bk-row ${side}`} key={`${side}${l.p}`}>
      <i style={{ width: `${(l.cum / max) * 100}%`, background: side === 'ask' ? pal.bear : pal.bull }} />
      <span className="px">{l.p.toFixed(dec)}</span>
      <span className="q">{q(l.q)}</span>
    </div>
  );
  return (
    <div className="bk">
      {asks.map(row('ask'))}
      <div className="bk-mid">
        <b>{book.mid?.toFixed(dec + 1)}</b>
        <span>{t.spread} {book.spread?.toFixed(dec)}</span>
      </div>
      {book.bids.map(row('bid'))}
      {book.imbalance != null && (
        <div className="bk-imb" title={t.imb}>
          <i style={{ width: `${(book.imbalance + 1) * 50}%`, background: pal.bull }} />
          <i style={{ width: `${(1 - book.imbalance) * 50}%`, background: pal.bear }} />
        </div>
      )}
    </div>
  );
}
