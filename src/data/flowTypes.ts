/** What the engine sends to the screen for one perpetual: footprint, trade profile, book and the state of the data. */

export interface FpCell {
  /** Price of the level (lower edge of the group). */
  p: number;
  /** Volume bought by aggressors at this level (base currency). */
  buy: number;
  /** Volume sold by aggressors at this level (base currency). */
  sell: number;
  /** Diagonal buy imbalance: buy here against sell one level below. */
  ib: boolean;
  /** Diagonal sell imbalance: sell here against buy one level above. */
  is: boolean;
}

export interface FpBar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  buy: number;
  sell: number;
  delta: number;
  vol: number;
  trades: number;
  /** Price of the level with the most volume in this bar. */
  poc: number;
  /** Cumulative delta at the close of this bar, from the first trade held. */
  cvd: number;
  cells: FpCell[];
  /** The bar has not closed yet. */
  open: boolean;
  /** Trades are missing inside this bar (a hole) or its start was not recovered. */
  gap: boolean;
}

export interface ProfileLevel {
  p: number;
  buy: number;
  sell: number;
}

export interface TradeProfile {
  levels: ProfileLevel[];
  poc: number;
  vah: number;
  val: number;
  vol: number;
  from: number;
  to: number;
}

export interface BookLevel {
  p: number;
  q: number;
  cum: number;
}

export interface BookView {
  bids: BookLevel[];
  asks: BookLevel[];
  mid: number | null;
  spread: number | null;
  /** (bids - asks) / (bids + asks) over the levels shown, -1 to 1. */
  imbalance: number | null;
  /** live: in sync; resync: waiting for a new snapshot; off: not subscribed. */
  state: 'live' | 'resync' | 'off';
  updatedAt: number | null;
}

export interface FlowHole {
  from: number;
  to: number;
  missing: number;
}

export interface FlowStatus {
  symbol: string;
  socket: 'connecting' | 'open' | 'closed';
  trades: number;
  from: number | null;
  to: number | null;
  recovery: {
    running: boolean;
    done: boolean;
    hours: number;
    targetFrom: number;
    oldest: number | null;
    fetched: number;
    error: string | null;
  };
  holes: FlowHole[];
  /** Share of trade ids present between the first and the last held (1 = none missing). */
  coverage: number;
  /** No message from OKX for too long: nothing here should be read as current. */
  stale: boolean;
  lastTradeAt: number | null;
}

export interface OrderFlowView {
  symbol: string;
  tf: number;
  /** Price grouping in ticks and in price. */
  groupTicks: number;
  group: number;
  tickSize: number;
  ratio: number;
  now: number;
  bars: FpBar[];
  profile: TradeProfile | null;
  book: BookView | null;
  status: FlowStatus;
}
