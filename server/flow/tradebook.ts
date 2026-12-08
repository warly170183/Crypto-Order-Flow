import type { TradeRows } from '../../src/model/footprint';

export interface Trade {
  id: number;
  t: number;
  px: number;
  /** Quantity in base currency (contracts already converted). */
  q: number;
  /** 1 = the aggressor bought, 0 = the aggressor sold. */
  side: 0 | 1;
}

export interface Hole {
  /** Last id held before the hole and first id held after it. */
  afterId: number;
  beforeId: number;
  fromT: number;
  toT: number;
  missing: number;
}

/**
 * Every trade of one perpetual, oldest first, one column per field.
 * OKX trade ids run one after another, so a jump in ids is a trade that is missing.
 */
export class TradeBook implements TradeRows {
  ids: number[] = [];
  ts: number[] = [];
  px: number[] = [];
  q: number[] = [];
  side: number[] = [];
  holes: Hole[] = [];
  /** Bumped when anything other than a plain append changes. */
  version = 0;
  /** Bumped on every trade. */
  count = 0;
  private staged: Trade[] = [];

  get length() {
    return this.ids.length;
  }
  get first(): number | null {
    return this.ts.length ? this.ts[0] : null;
  }
  get last(): number | null {
    return this.ts.length ? this.ts[this.ts.length - 1] : null;
  }
  get lastId(): number | null {
    return this.ids.length ? this.ids[this.ids.length - 1] : null;
  }
  get firstId(): number | null {
    return this.ids.length ? this.ids[0] : null;
  }

  /** A trade from the live stream. Returns false for one already held. */
  addLive(tr: Trade): boolean {
    const n = this.ids.length;
    if (!n || tr.id > this.ids[n - 1]) {
      if (n && tr.id > this.ids[n - 1] + 1) {
        this.holes.push({ afterId: this.ids[n - 1], beforeId: tr.id, fromT: this.ts[n - 1], toT: tr.t, missing: tr.id - this.ids[n - 1] - 1 });
        this.version++;
      }
      this.push(tr);
      return true;
    }
    // Late or repeated: place it by id.
    const at = this.indexOfId(tr.id);
    if (at.found) return false;
    this.stage(tr);
    this.flush();
    return true;
  }

  private push(tr: Trade) {
    this.ids.push(tr.id);
    this.ts.push(tr.t);
    this.px.push(tr.px);
    this.q.push(tr.q);
    this.side.push(tr.side);
    this.count++;
  }

  private stage(tr: Trade) {
    this.staged.push(tr);
  }

  /** Older trades from the history route; merged by flush(). */
  addHistory(trades: Trade[]) {
    for (const t of trades) this.staged.push(t);
  }

  get pending() {
    return this.staged.length;
  }

  /** Merges what was staged into the held trades, dropping repeats, and finds the holes again. */
  flush() {
    if (!this.staged.length) return;
    const add = this.staged.sort((a, b) => a.id - b.id);
    this.staged = [];
    const n = this.ids.length;
    const ids: number[] = [];
    const ts: number[] = [];
    const px: number[] = [];
    const q: number[] = [];
    const side: number[] = [];
    let i = 0;
    let j = 0;
    let lastId = -1;
    const take = (id: number, t: number, p: number, qq: number, s: number) => {
      if (id === lastId) return;
      lastId = id;
      ids.push(id);
      ts.push(t);
      px.push(p);
      q.push(qq);
      side.push(s);
    };
    while (i < n || j < add.length) {
      if (j >= add.length || (i < n && this.ids[i] <= add[j].id)) {
        take(this.ids[i], this.ts[i], this.px[i], this.q[i], this.side[i]);
        i++;
      } else {
        const a = add[j++];
        take(a.id, a.t, a.px, a.q, a.side);
      }
    }
    this.ids = ids;
    this.ts = ts;
    this.px = px;
    this.q = q;
    this.side = side;
    this.count += add.length;
    this.findHoles();
    this.version++;
  }

  findHoles() {
    const holes: Hole[] = [];
    for (let i = 1; i < this.ids.length; i++) {
      const jump = this.ids[i] - this.ids[i - 1];
      if (jump > 1) holes.push({ afterId: this.ids[i - 1], beforeId: this.ids[i], fromT: this.ts[i - 1], toT: this.ts[i], missing: jump - 1 });
    }
    this.holes = holes;
  }

  /** 1 when no trade is missing between the first and last held. */
  coverage(): number {
    const n = this.ids.length;
    if (n < 2) return 1;
    return n / (this.ids[n - 1] - this.ids[0] + 1);
  }

  indexOfId(id: number): { found: boolean; at: number } {
    let lo = 0;
    let hi = this.ids.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.ids[mid] < id) lo = mid + 1;
      else hi = mid;
    }
    return { found: lo < this.ids.length && this.ids[lo] === id, at: lo };
  }

  /** Drops trades older than t to keep memory bounded. */
  trimBefore(t: number) {
    let k = 0;
    while (k < this.ts.length && this.ts[k] < t) k++;
    if (!k) return;
    this.ids = this.ids.slice(k);
    this.ts = this.ts.slice(k);
    this.px = this.px.slice(k);
    this.q = this.q.slice(k);
    this.side = this.side.slice(k);
    this.findHoles();
    this.version++;
  }
}
