import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import type { Flow, FlowAsset } from '../model/flow';
import { fill } from '../i18n/lang';
import { useI18n } from '../i18n/LocaleContext';
import { buildUpText, displayCheck, pick, sectorName } from '../i18n/display';
import { Trend15 } from './Board';
import { Candles } from './Candles';
import { VolumeProfileIndicator } from './VolumeProfile';
import { compactUsd, price, signedPct, signedPrice } from './format';

interface DropdownProps {
  assets: FlowAsset[];
  selected: string | null;
  onSelect: (symbol: string | null) => void;
}

export function AssetDropdown({ assets, selected, onSelect }: DropdownProps) {
  const { m } = useI18n();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const selectedAsset = useMemo(
    () => (selected ? assets.find(a => a.symbol === selected) ?? null : null),
    [assets, selected],
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    requestAnimationFrame(() => filterRef.current?.focus());
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const s = q.trim().toUpperCase();
    if (!s) return assets;
    return assets.filter(a => a.symbol.includes(s) || a.name.toUpperCase().includes(s));
  }, [assets, q]);

  const sideCls = selectedAsset
    ? selectedAsset.side === 'bullish'
      ? 'bull'
      : selectedAsset.side === 'bearish'
        ? 'bear'
        : 'flat'
    : '';

  return (
    <div className="asset-dd" ref={rootRef}>
      <button
        type="button"
        className={`btn asset-dd-btn${selectedAsset ? ' active' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={m.selectAssetAria}
        onClick={() => setOpen(v => !v)}
      >
        {selectedAsset ? (
          <>
            <span className={`dd-dot ${sideCls}`} aria-hidden="true" />
            <b>{selectedAsset.symbol}</b>
            <span className={`mono ${sideCls}`}>{signedPct(selectedAsset.changePct)}</span>
          </>
        ) : (
          <span>
            {m.selectAsset} ({assets.length})
          </span>
        )}
        <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>

      {open && (
        <div className="asset-dd-menu" role="dialog" aria-label={m.selectAssetAria}>
          <div className="asset-dd-top">
            <input
              ref={filterRef}
              type="text"
              className="asset-dd-filter"
              value={q}
              placeholder={m.filterAssets}
              aria-label={m.filterAssets}
              spellCheck={false}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && filtered[0]) {
                  onSelect(filtered[0].symbol);
                  setOpen(false);
                  setQ('');
                }
              }}
            />
            {selected && (
              <button
                type="button"
                className="asset-dd-clear"
                onClick={() => {
                  onSelect(null);
                  setOpen(false);
                  setQ('');
                }}
              >
                {m.clearSelection}
              </button>
            )}
          </div>
          <ul className="asset-dd-list" role="listbox">
            {filtered.length === 0 && <li className="asset-dd-empty">{m.noMatches}</li>}
            {filtered.map(a => {
              const sc = a.side === 'bullish' ? 'bull' : a.side === 'bearish' ? 'bear' : 'flat';
              const isSelected = a.symbol === selected;
              return (
                <li key={a.symbol} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    className={`asset-dd-item${isSelected ? ' on' : ''}`}
                    onClick={() => {
                      onSelect(isSelected ? null : a.symbol);
                      setOpen(false);
                      setQ('');
                    }}
                  >
                    <span className="dd-left">
                      <span className={`dd-dot ${sc}`} aria-hidden="true" />
                      <b>{a.symbol}</b>
                      <span className="dd-name">{a.name}</span>
                    </span>
                    <span className="dd-right">
                      <Trend15 pct={a.change15mPct} />
                      <span className={`mono ${sc}`}>{signedPct(a.changePct)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

interface SpotlightProps {
  flow: Flow;
  asset: FlowAsset;
  onClear: () => void;
  onOpenDetail: () => void;
}

export function SelectedAssetPanel({ flow, asset: a, onClear, onOpenDetail }: SpotlightProps) {
  const { lang, m } = useI18n();
  const sc = a.side === 'bullish' ? 'bull' : a.side === 'bearish' ? 'bear' : 'flat';
  const sector = sectorName(a.sector, a.sectorLabel, m, lang);
  const buildUp = buildUpText(a.buildUp.code, a.buildUp.label, 'full', m, lang);
  const scope = pick(flow.window.scope, m.windows[flow.window.id].scope, lang);
  const levelKind = a.support?.kind ?? a.resistance?.kind;
  const supportLegend = levelKind === 'options' ? m.legendSupportOptions : levelKind === 'volume' ? m.legendSupportVolume : m.legendSupport;
  const resistanceLegend = levelKind === 'options' ? m.legendResistanceOptions : levelKind === 'volume' ? m.legendResistanceVolume : m.legendResistance;

  return (
    <section className={`focus-panel side-${sc}`} aria-label={a.symbol}>
      <div className="focus-head">
        <div className="focus-id">
          <span className="focus-tag">{m.selectedAssetLabel}</span>
          <h2>{a.symbol}</h2>
          <span className="focus-name">
            {a.name} · {sector} · {scope}
          </span>
        </div>
        <div className="focus-quote">
          <span className={`focus-pct ${sc}`}>{signedPct(a.changePct)}</span>
          <span className="focus-px mono">
            {price(a.price)} <em>{signedPrice(a.price - a.base)}</em>
          </span>
          <Trend15 pct={a.change15mPct} />
        </div>
        <div className="focus-actions">
          <button type="button" className="btn" onClick={onOpenDetail}>
            {m.openFullDetail}
          </button>
          <button type="button" className="btn icon" onClick={onClear} aria-label={m.clearSelection} title={m.clearSelection}>
            <X size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="focus-body">
        <div className="focus-chart">
          <div className="focus-chart-cap">
            <span>{m.candlesLabel}</span>
            <div className="focus-legend">
              <span><i className="sw sup" />{supportLegend}</span>
              <span><i className="sw res" />{resistanceLegend}</span>
              {a.zone && <span><i className="sw zone" />{m.zone} (15m OI)</span>}
            </div>
          </div>
          <Candles candles={a.candles} width={680} height={176} max={72} support={a.support} resistance={a.resistance} zone={a.zone} detailed className="focus-candles" />
          <VolumeProfileIndicator
            candles={a.candles}
            spotPrice={a.price}
            support={a.support}
            resistance={a.resistance}
          />
        </div>

        <div className="focus-stats-col">
          <dl className="focus-stats">
            <div>
              <dt>{m.statBuildUp}</dt>
              <dd>{buildUp}</dd>
            </div>
            <div>
              <dt>{m.statOi}</dt>
              <dd className="mono">
                {compactUsd(a.oiValue)} {a.oiChangePct != null && <em>({signedPct(a.oiChangePct)})</em>}
              </dd>
            </div>
            <div>
              <dt>{m.statFunding}</dt>
              <dd className="mono">{a.funding != null ? `${(a.funding * 100).toFixed(4)}%` : '—'}</dd>
            </div>
            <div>
              <dt>{m.statTaker}</dt>
              <dd className="mono">{a.takerBuyShare != null ? `${(a.takerBuyShare * 100).toFixed(1)}%` : '—'}</dd>
            </div>
            <div>
              <dt>{m.statSupport}</dt>
              <dd className="mono bull">{a.support ? price(a.support.price) : '—'}</dd>
            </div>
            <div>
              <dt>{m.statResistance}</dt>
              <dd className="mono bear">{a.resistance ? price(a.resistance.price) : '—'}</dd>
            </div>
          </dl>

          <div className="focus-checks" title={fill(m.convictionTip, { held: a.checksHeld, counted: a.checksCounted })}>
            <span className="focus-checks-head">
              {m.whyRank} · <b>{a.checksHeld}/{a.checksCounted}</b>
            </span>
            <ul>
              {a.checks.map(c => {
                const text = displayCheck(c, a, flow, m, lang);
                const cls = c.pass == null ? 'na' : c.pass ? 'ok' : 'no';
                return (
                  <li key={c.id} className={cls} title={text.note}>
                    <i>{c.pass == null ? '–' : c.pass ? '✓' : '✕'}</i>
                    <span>{text.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

