import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { BRAND } from './config';
import { useMarket, type MarketState } from './hooks/useMarket';
import { fill } from './i18n/lang';
import { useI18n } from './i18n/LocaleContext';
import { namedSource, pick } from './i18n/display';
import { buildFlow, WINDOWS, type Flow, type WindowId } from './model/flow';
import { boardText } from './model/report';
import { selectUniverse, UNIVERSES, universeDef, type UniverseId } from './model/universe';
import { Architecture } from './ui/Architecture';
import { AssetDropdown, SelectedAssetPanel } from './ui/AssetSelect';
import { Board } from './ui/Board';
import { Detail } from './ui/Detail';
import { Search } from './ui/Search';
import { UserManual } from './ui/UserManual';
import { H, W } from './ui/geometry';
import { dayLabel } from './ui/format';
import { applyTheme, PALETTES, type Theme } from './ui/palette';
import { PaletteContext, usePalette } from './ui/usePalette';

const read = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const write = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
};

function initial() {
  const q = new URLSearchParams(location.search);
  const win = q.get('w') ?? read('gof.window.crypto');
  const uni = q.get('u') ?? read('gof.universe.crypto');
  const t = q.get('theme') ?? read('gof.theme');
  const v = q.get('view');
  const view: 'board' | 'arch' | 'manual' = v === 'arch' ? 'arch' : v === 'manual' ? 'manual' : 'board';
  const theme: Theme = t === 'dark' || t === 'light' ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return { win, uni, theme, view };
}

const pickWindow = (w: string | null): WindowId => (WINDOWS.some(x => x.id === w) ? (w as WindowId) : WINDOWS[0].id);

function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function App() {
  const { lang, setLang, m } = useI18n();
  const init = useMemo(initial, []);
  const [windowId, setWindowId] = useState<WindowId>(() => pickWindow(init.win));
  const [universe, setUniverse] = useState<UniverseId>(() => universeDef(init.uni).id);
  const [view, setView] = useState<'board' | 'arch' | 'manual'>(init.view);
  const [theme, setTheme] = useState<Theme>(init.theme);
  const [hover, setHover] = useState<string | null>(null);
  const [hoverSector, setHoverSector] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const now = useNow();
  const state = useMarket();

  useLayoutEffect(() => {
    applyTheme(theme);
    write('gof.theme', theme);
  }, [theme]);

  useEffect(() => {
    write('gof.window.crypto', windowId);
    write('gof.universe.crypto', universe);
  }, [windowId, universe]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const flow = useMemo<Flow | null>(() => {
    if (!state.data) return null;
    return buildFlow(state.data, windowId, { symbols: selectUniverse(state.data, universe) });
  }, [state.data, windowId, universe]);

  const allFlow = useMemo<Flow | null>(() => {
    if (!state.data) return null;
    if (universe === 'top80' && flow) return flow;
    return buildFlow(state.data, windowId);
  }, [state.data, windowId, universe, flow]);

  const selectedAsset = flow && selected ? flow.assets.find(a => a.symbol === selected) ?? null : null;
  const pinnedAsset = flow && pinned ? flow.assets.find(a => a.symbol === pinned) ?? null : null;
  const pickSymbol = useCallback(
    (symbol: string) => {
      if (flow && !flow.assets.some(a => a.symbol === symbol)) setUniverse('top80');
      setPinned(symbol);
    },
    [flow],
  );
  const selectSymbol = useCallback(
    (symbol: string | null) => {
      if (!symbol) {
        setSelected(null);
        return;
      }
      if (flow && !flow.assets.some(a => a.symbol === symbol)) setUniverse('top80');
      setSelected(symbol);
      if (view !== 'board') setView('board');
    },
    [flow, view],
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1.6, el.clientWidth / (W + 48)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, flow != null]);

  const saveImage = useCallback(async () => {
    if (!frameRef.current) return;
    setBusy('image');
    try {
      const url = await toPng(frameRef.current, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: PALETTES[theme].bg,
        filter: node => !(node instanceof HTMLElement && node.classList.contains('hint')),
      });
      const link = document.createElement('a');
      link.download = `crypto-order-flow-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`;
      link.href = url;
      link.click();
    } catch (e) {
      console.error(e);
      setToast(m.toastImageFail);
    } finally {
      setBusy(null);
    }
  }, [theme, m]);

  const copyForAi = useCallback(async () => {
    if (!flow) return;
    const text = boardText(flow, { universe: universeDef(universe).label });
    try {
      await navigator.clipboard.writeText(text);
      setToast(m.toastCopied);
    } catch {
      setToast(m.toastClipboard);
    }
  }, [flow, universe, m]);

  const marketLong = pick('Crypto perpetual futures', m.marketLong, lang);
  const universeLabel = pick(universeDef(universe).label, m.universes[universe].label, lang);
  const sessionLabel = flow ? dayLabel(flow.asOf, lang) : '';

  return (
    <PaletteContext.Provider value={PALETTES[theme]}>
      <div className={`app${state.down || state.status?.phase === 'offline' ? ' old-data' : ''}`}>
        <header className="topbar">
          <a className="brand" href={BRAND.repoUrl} target="_blank" rel="noreferrer">
            <Logo />
            <span>
              <b>{BRAND.name}</b>
              <em>by {BRAND.author}</em>
            </span>
          </a>
          <div className="controls">
            <Segmented
              value={view}
              options={[
                { value: 'board', label: m.navBoard },
                { value: 'manual', label: m.navManual },
                { value: 'arch', label: m.navArch },
              ]}
              onChange={setView}
              strong
            />
            {view === 'board' && (
              <>
                <Segmented
                  value={windowId}
                  options={WINDOWS.map(w => ({
                    value: w.id,
                    label: pick(w.label, m.windows[w.id].label, lang),
                    title: pick(w.scope, m.windows[w.id].scope, lang),
                  }))}
                  onChange={v => setWindowId(v)}
                  strong
                />
                <Segmented
                  value={universe}
                  options={UNIVERSES.map(u => ({
                    value: u.id,
                    label: pick(u.label, m.universes[u.id].label, lang),
                    title: pick(u.hint, m.universes[u.id].hint, lang),
                  }))}
                  onChange={v => setUniverse(v)}
                />
              </>
            )}
          </div>
          <div className="actions">
            {allFlow && <AssetDropdown assets={allFlow.assets} selected={selected} onSelect={selectSymbol} />}
            {flow && <Search assets={state.data?.assets ?? []} onPick={pickSymbol} />}
            {view === 'board' && (
              <button className="btn" onClick={copyForAi} disabled={!flow} title={m.copyAiTitle}>
                {m.copyAi}
              </button>
            )}
            {view === 'board' && (
              <button className="btn" onClick={saveImage} disabled={!flow || busy === 'image'}>
                {busy === 'image' ? m.saving : m.saveImage}
              </button>
            )}
            <div className="seg lang" role="group" aria-label={m.language}>
              <button type="button" aria-pressed={lang === 'es'} className={lang === 'es' ? 'on' : ''} onClick={() => setLang('es')}>
                ES
              </button>
              <button type="button" aria-pressed={lang === 'en'} className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>
                EN
              </button>
            </div>
            <button className="btn icon" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={m.toggleTheme} title={m.toggleTheme}>
              {theme === 'light' ? '☾' : '☀'}
            </button>
          </div>
        </header>
        <StatusBar state={state} now={now} />
        <main>
          {view === 'arch' ? (
            <Architecture
              flow={flow}
              onOpenBoard={() => {
                setView('board');
                scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onInspectAsset={pickSymbol}
            />
          ) : view === 'manual' ? (
            <UserManual
              flow={flow}
              windowId={windowId}
              universe={universe}
              onSelectWindow={setWindowId}
              onSelectUniverse={setUniverse}
              onInspectAsset={selectSymbol}
              onOpenBoard={() => {
                setView('board');
                scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onToast={setToast}
            />
          ) : (
            <>
              {!flow && <Loading state={state} />}
              {flow && selectedAsset && (
                <SelectedAssetPanel
                  flow={flow}
                  asset={selectedAsset}
                  onClear={() => setSelected(null)}
                  onOpenDetail={() => setPinned(selectedAsset.symbol)}
                />
              )}
              {flow && (
                <div className="stage" ref={stageRef} style={{ height: (H + 92) * scale }}>
                  <div className="scaler" style={{ transform: `scale(${scale})`, width: W + 48 }}>
                    <div className="frame" ref={frameRef}>
                      <div className="frame-head">
                        <span className="fb">
                          <Logo />
                          <b>{BRAND.name}</b>
                        </span>
                        <span className="t">
                          <b>{marketLong}</b> · {universeLabel} · {sessionLabel}
                        </span>
                        <span className="hint">{m.hint}</span>
                        <span className="u">{BRAND.repoUrl.replace('https://', '')}</span>
                      </div>
                      <Board flow={flow} hot={hover ?? selected ?? pinned} hotSector={hoverSector} onHover={setHover} onHoverSector={setHoverSector} onPick={setPinned} />
                    </div>
                  </div>
                </div>
              )}
              {flow && <ChartGuide />}
            </>
          )}
        </main>
        <footer className="foot">
          <p>
            <b>{m.footerHowTitle}</b> {m.footerHow} {m.footerHowCrypto}{' '}
            <button
              type="button"
              className="arch-inline-link"
              onClick={() => {
                setView(view === 'manual' ? 'board' : 'manual');
                scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              {view === 'manual' ? `← ${m.navBoard}` : `${m.navManual} →`}
            </button>
            {' · '}
            <button
              type="button"
              className="arch-inline-link"
              onClick={() => {
                setView(view === 'arch' ? 'board' : 'arch');
                scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              {view === 'arch' ? `← ${m.navBoard}` : `${m.navArch} →`}
            </button>
          </p>
          <p className="muted">
            {m.footerData} {m.footerDataCrypto} {m.footerDisclaimer}{' '}
            {m.footerOss} <a href={BRAND.repoUrl} target="_blank" rel="noreferrer">{BRAND.repoUrl.replace('https://', '')}</a>.{' '}
            {m.footerInspiredBefore} <a href="https://github.com/MrChartist/order-flow" target="_blank" rel="noreferrer">Order Flow</a>
            {m.footerInspiredAfter}
          </p>
        </footer>
        {flow && pinnedAsset && <Detail flow={flow} asset={pinnedAsset} onClose={() => setPinned(null)} />}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>
    </PaletteContext.Provider>
  );
}

function ChartGuide() {
  const { m } = useI18n();
  return (
    <section className="guide" aria-label={m.guideTitle}>
      <div className="guide-head">
        <h2>{m.guideTitle}</h2>
        <p>{m.guideSubtitle}</p>
      </div>
      <div className="guide-grid">
        {m.guideItems.map(item => (
          <article key={item.title} className="guide-card">
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function StatusBar({ state, now }: { state: MarketState; now: number }) {
  const { lang, m } = useI18n();
  const { data, status, down } = state;
  const time = (t: number) => new Date(t).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  const ago = status?.lastRefresh ? Math.max(0, Math.round((now - status.lastRefresh) / 60_000)) : null;
  const updated = ago == null ? '' : ago < 1 ? m.updatedNow : fill(m.updatedMin, { min: ago });
  // Anything short of fresh data is said in words and never shown as "Live".
  const problem = down
    ? data ? fill(m.engineDownData, { time: time(data.asOf) }) : m.engineDown
    : status?.phase === 'offline'
      ? fill(m.offlineData, { time: data ? time(data.asOf) : '—' })
      : status?.phase === 'error'
        ? fill(m.okxError, { error: status.message ?? '' })
        : null;
  if (problem) {
    return (
      <div className="statusbar alert" role="alert">
        <span className="dot" />
        <b>{m.noLive}</b>
        <span>{problem}</span>
      </div>
    );
  }
  if (!data || !status) {
    return (
      <div className="statusbar closed">
        <span className="dot" />
        <span>{status ? m.loadingCrypto : m.loadingConnect}</span>
      </div>
    );
  }
  return (
    <div className="statusbar open">
      <span className="dot" />
      <b>{m.live}</b>
      <span>{fill(m.cryptoLine, { source: namedSource(data.source, m, lang), count: data.assets.length })}</span>
      {data.pending.length > 0 && <span>{fill(m.pendingCount, { count: data.pending.length })}</span>}
      {data.stale.length > 0 && <span className="warn">{fill(m.staleList, { list: data.stale.join(', ') })}</span>}
      <span className="status-right">
        <span className="muted">{updated}</span>
      </span>
    </div>
  );
}

function Loading({ state }: { state: MarketState }) {
  const { m } = useI18n();
  const s = state.status;
  return (
    <div className="loading">
      <div className="spinner" />
      <p>{s ? m.loadingCrypto : m.loadingConnect}</p>
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  strong,
}: {
  value: T;
  options: Array<{ value: T; label: string; title?: string }>;
  onChange: (v: T) => void;
  strong?: boolean;
}) {
  return (
    <div className={`seg${strong ? ' strong' : ''}`} role="tablist">
      {options.map(o => (
        <button key={o.value} role="tab" title={o.title} aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Logo() {
  const pal = usePalette();
  return (
    <svg className="logo" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill={pal.ink} />
      <path d="M5 16 C10 16 11 8 16 8 L20 8 C23 8 24 6 27 6" fill="none" stroke="#22c55e" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M5 16 C10 16 11 24 16 24 L20 24 C23 24 24 26 27 26" fill="none" stroke="#f43f5e" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M5 16 L27 16" stroke={pal.bg} strokeOpacity={0.5} strokeWidth={1.4} strokeDasharray="2 2" />
    </svg>
  );
}

export default App;
