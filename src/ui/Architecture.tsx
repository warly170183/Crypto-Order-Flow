import { useMemo, useState } from 'react';
import type { Flow, FlowAsset } from '../model/flow';
import { compactUsd, price, signedPct } from './format';
import { FONT, MONO } from './palette';
import { usePalette } from './usePalette';

interface Props {
  flow: Flow | null;
  onOpenBoard: () => void;
  onInspectAsset?: (symbol: string) => void;
}

type StageId = 'sources' | 'engine' | 'model' | 'board';
type FailoverMode = 'binance' | 'bybit' | 'okx' | 'gate' | 'demo';

interface StageInfo {
  id: StageId;
  step: string;
  title: string;
  subtitle: string;
  summary: string;
  bullets: string[];
  codeRef: string;
}

const STAGES: StageInfo[] = [
  {
    id: 'sources',
    step: '01',
    title: 'Ingesta Multi-Exchange y Opciones',
    subtitle: 'Binance · Bybit · OKX · Gate.io · Deribit',
    summary:
      'La aplicación consulta APIs públicas de futuros perpetuos sin necesidad de claves privadas. Si un exchange falla o bloquea la red, cambia automáticamente al siguiente proveedor en orden de prioridad.',
    bullets: [
      'Selecciona los Top 80 perpetuos USDT por volumen de 24 horas (siempre incluye BTC y ETH).',
      'Descarga velas de 5 minutos (48h de historial), Open Interest (OI) cada 5m, Taker Buy Volume y Funding Rate.',
      'En BTC y ETH consulta además Deribit para construir los muros de Put/Call OI por strike.',
    ],
    codeRef: 'src/data/crypto.ts · loadCrypto()',
  },
  {
    id: 'engine',
    step: '02',
    title: 'Motor en Servidor y Caché ETag',
    subtitle: 'CryptoEngine · Store · API REST',
    summary:
      'Un servidor Node.js mantiene los datos vivos en memoria, refrescando las últimas 3 velas y el OI cada 60 segundos y recalculando el universo completo cada 30 minutos.',
    bullets: [
      'Cada actualización incrementa la versión del snapshot para responder 304 Not Modified vía ETag.',
      'Calcula y cachea las vistas por ventana (24h, 4h, 1h) y universo (Top 20, 40, 80).',
      'Si el cliente no alcanza al servidor o los exchanges están inaccesibles, activa un mercado cripto determinista de demostración.',
    ],
    codeRef: 'server/crypto/engine.ts · server/store.ts',
  },
  {
    id: 'model',
    step: '03',
    title: 'Modelo de Order Flow y Convicción',
    subtitle: 'Build-up OI · 5 Checks · Niveles S/R',
    summary:
      'Cada perpetuo se normaliza a 0% al inicio de la ventana seleccionada, se clasifica en Alcista, Bajista o Rango, y se evalúa la calidad real de la participación detrás del movimiento.',
    bullets: [
      'Cruza Δ Precio contra Δ Open Interest para distinguir compras/ventas reales de cierres forzados.',
      'Evalúa 5 comprobaciones independientes (OI fresco, ventana corta, agresores Taker, BTC y sector).',
      'Calcula el Strength Score compuesto para ordenar el liderazgo y detecta zonas de entrada OI de 15m.',
    ],
    codeRef: 'src/model/flow.ts · buildFlow()',
  },
  {
    id: 'board',
    step: '04',
    title: 'Lienzo Espacial y Desglose',
    subtitle: 'Sectores · Túneles · Perfiles · Velas',
    summary:
      'El tablero traduce cientos de series temporales en una única lectura espacial sin solapamientos: de las trayectorias normalizadas a las tarjetas detalladas.',
    bullets: [
      'A la izquierda ordena los 10 sectores cripto (Majors, L1, L2, DeFi, Memes, AI, RWA, etc.) por mediana.',
      'Las líneas fluyen por túneles alcistas o bajistas hacia puertos de conexión según su rango de fuerza.',
      'Los 3 líderes de cada lado obtienen tarjeta con mini-velas; los 2 siguientes muestran perfil de liquidez/opciones.',
    ],
    codeRef: 'src/ui/Board.tsx · src/ui/geometry.ts',
  },
];

export function Architecture({ flow, onOpenBoard, onInspectAsset }: Props) {
  const pal = usePalette();
  const [activeStage, setActiveStage] = useState<StageId>('sources');
  const [failover, setFailover] = useState<FailoverMode>('binance');

  // Module 2: Build-up interactive matrix state
  const [simPrice, setSimPrice] = useState<number>(3.6);
  const [simOi, setSimOi] = useState<number>(6.4);
  const [pickedQuadAsset, setPickedQuadAsset] = useState<string | null>(null);

  // Module 3: Conviction & Strength lab state
  const [selectedSymbol, setSelectedSymbol] = useState<string>('');
  const [labMoveRank, setLabMoveRank] = useState<number>(82);
  const [labOiRank, setLabOiRank] = useState<number>(74);
  const [labChecks, setLabChecks] = useState<[boolean, boolean, boolean, boolean, boolean]>([true, true, true, true, false]);

  // Module 4: Level mode toggle
  const [levelMode, setLevelMode] = useState<'options' | 'volume'>('options');
  const [anatomyZone, setAnatomyZone] = useState<'sectors' | 'lines' | 'tunnels' | 'cards'>('lines');

  const currentStage = STAGES.find(s => s.id === activeStage) ?? STAGES[0];

  const liveSourceLabel = flow?.source ?? 'Binance perps';
  const liveCount = flow?.assets.length ?? 80;

  // Compute interactive Build-Up classification
  const buildUpResult = useMemo(() => {
    const flat = Math.abs(simPrice) < 0.5;
    const neutralOi = Math.abs(simOi) < 0.05;
    if (flat || neutralOi) {
      return {
        code: 'NEUTRAL',
        title: 'Sin cambio relevante de participación',
        enTitle: 'No change in participation',
        fresh: false,
        tone: 'flat' as const,
        desc: flat
          ? 'El precio varió menos que el umbral mínimo de la ventana; el activo permanece en la barra central de rango.'
          : 'El Open Interest se mantuvo prácticamente plano; no hay evidencia clara de apertura ni cierre neto de contratos.',
      };
    }
    if (simPrice > 0 && simOi > 0) {
      return {
        code: 'LONG_BUILD',
        title: 'Acumulación Larga (Long build-up)',
        enTitle: 'Long build-up',
        fresh: true,
        tone: 'bull' as const,
        desc: 'Suben el precio y el Open Interest simultáneamente. Entran compradores abriendo nuevas posiciones largas con convicción.',
      };
    }
    if (simPrice > 0 && simOi < 0) {
      return {
        code: 'SHORT_COVER',
        title: 'Cierre de Cortos (Short covering)',
        enTitle: 'Short covering',
        fresh: false,
        tone: 'bull' as const,
        desc: 'El precio sube mientras cae el Open Interest. La subida se explica por vendedores en corto recomprando para cerrar pérdidas, no por dinero nuevo.',
      };
    }
    if (simPrice < 0 && simOi > 0) {
      return {
        code: 'SHORT_BUILD',
        title: 'Acumulación Corta (Short build-up)',
        enTitle: 'Short build-up',
        fresh: true,
        tone: 'bear' as const,
        desc: 'Cae el precio mientras sube el Open Interest. Los operadores están abriendo posiciones cortas agresivas apostando a la baja.',
      };
    }
    return {
      code: 'LONG_UNWIND',
      title: 'Liquidación Larga (Long unwinding)',
      enTitle: 'Long unwinding',
      fresh: false,
      tone: 'bear' as const,
      desc: 'Bajan el precio y el Open Interest a la vez. Los compradores anteriores están cerrando o siendo liquidados, reduciendo el apalancamiento.',
    };
  }, [simPrice, simOi]);

  // Dual simulated 12-bar curve for Module 2
  const simCurves = useMemo(() => {
    const pts = 13;
    const pArr: number[] = [0];
    const oiArr: number[] = [0];
    for (let i = 1; i < pts; i++) {
      const t = i / (pts - 1);
      const wave = Math.sin(t * Math.PI * 2.2) * 0.14;
      pArr.push(simPrice * (t + wave * (1 - t)));
      oiArr.push(simOi * (Math.pow(t, 0.9) - wave * 0.6 * (1 - t)));
    }
    return { pArr, oiArr };
  }, [simPrice, simOi]);

  // Live scatter points for Module 2 from current flow
  const liveScatter = useMemo(() => {
    if (!flow) return [];
    return flow.assets
      .filter(a => a.oiChangePct != null && Number.isFinite(a.oiChangePct))
      .slice(0, 40)
      .map(a => ({
        symbol: a.symbol,
        name: a.name,
        pricePct: a.changePct,
        oiPct: a.oiChangePct!,
        side: a.side,
        label: a.buildUp.label,
      }));
  }, [flow]);

  // Module 3: Strength score computation
  const labAsset: FlowAsset | null = useMemo(() => {
    if (!flow || !selectedSymbol) return null;
    return flow.assets.find(a => a.symbol === selectedSymbol) ?? null;
  }, [flow, selectedSymbol]);

  const effectiveMove = labAsset ? Math.min(100, Math.round((Math.abs(labAsset.changePct) / Math.max(1, ...flow!.assets.map(x => Math.abs(x.changePct)))) * 100)) : labMoveRank;
  const effectiveOi = labAsset
    ? labAsset.oiChangePct != null
      ? Math.min(100, Math.round(Math.abs(labAsset.oiChangePct) * 8))
      : 35
    : labOiRank;
  const checksPassed = labAsset ? labAsset.checksHeld : labChecks.filter(Boolean).length;
  const checksTotal = labAsset ? Math.max(1, labAsset.checksCounted) : 5;
  const strengthScore = 0.5 * (effectiveMove / 100) + 0.25 * (effectiveOi / 100) + 0.25 * (checksPassed / checksTotal);

  const slotTier =
    strengthScore >= 0.72
      ? { label: 'Tarjeta Destacada (Top 3)', hint: 'Aparece en la columna derecha con gráfico de velas y niveles S/R' }
      : strengthScore >= 0.54
        ? { label: 'Perfil Alto (Top 4–5)', hint: 'Aparece en la columna de perfiles con histograma de volumen u opciones' }
        : { label: 'Tile en Cuadrícula', hint: 'Aparece en la matriz 3×N con intensidad de color proporcional al movimiento' };

  const sampleCoins = useMemo(() => {
    if (!flow) return [];
    return [...flow.featured.bullish.slice(0, 2), ...flow.featured.bearish.slice(0, 2), ...(flow.benchmark ? [flow.benchmark] : [])];
  }, [flow]);

  const checkNames = [
    { id: 'fresh', title: '1. Nuevas posiciones (OI)', desc: 'El Open Interest crece en la misma dirección que el movimiento.' },
    { id: 'confirm', title: '2. Ventana corta alineada', desc: `El último tramo (${flow?.window.confirm ?? '1h'}) confirma el mismo sesgo.` },
    { id: 'flow', title: '3. Flujo agresor (Taker)', desc: 'Las órdenes a mercado compradoras (>50%) o vendedoras (<50%) lideran.' },
    { id: 'market', title: '4. Alineación con BTC', desc: 'Bitcoin (benchmark) se mueve en la misma dirección del activo.' },
    { id: 'sector', title: '5. Sector alineado', desc: 'La mediana de su sector cripto coincide con la dirección.' },
  ];

  return (
    <div className="arch">
      {/* Hero intro */}
      <section className="arch-hero">
        <div className="arch-hero-copy">
          <p className="arch-kicker">Arquitectura del sistema · Solo Criptomonedas</p>
          <h1>Cómo convierte el mercado de perpetuos en un mapa vivo de flujo</h1>
          <p className="arch-lead">
            Explora de forma interactiva cada etapa de la aplicación: desde la captura multi-exchange de velas y Open Interest hasta el motor matemático que mide la convicción detrás de cada movimiento.
          </p>
        </div>
        <div className="arch-hero-meta">
          <div className="arch-kpi">
            <span>Fuente activa</span>
            <b>{liveSourceLabel}</b>
          </div>
          <div className="arch-kpi">
            <span>Perpetuos en memoria</span>
            <b className="mono">{liveCount}</b>
          </div>
          <div className="arch-kpi">
            <span>Ventana del tablero</span>
            <b className="mono">{flow?.window.label ?? '24h'}</b>
          </div>
          <button type="button" className="arch-cta" onClick={onOpenBoard}>
            Volver al tablero en vivo →
          </button>
        </div>
      </section>

      {/* Module 1: Interactive Pipeline */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>01. Pipeline de datos y tolerancia a fallos</h2>
            <p>Haz clic en cualquier etapa del diagrama o simula una caída de exchange para ver cómo el flujo se redirige sin interrumpir el tablero.</p>
          </div>
          <div className="arch-controls-row" role="group" aria-label="Simular fuente activa">
            {([
              { id: 'binance', label: 'Binance (Principal)' },
              { id: 'bybit', label: 'Caída Binance → Bybit' },
              { id: 'okx', label: 'Caída Bybit → OKX' },
              { id: 'gate', label: 'Caída OKX → Gate.io' },
              { id: 'demo', label: 'Sin red → Demo' },
            ] as const).map(opt => (
              <button
                key={opt.id}
                type="button"
                className={`arch-tab${failover === opt.id ? ' on' : ''}`}
                onClick={() => setFailover(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <svg viewBox="0 0 760 340" className="arch-svg" role="img" aria-label="Diagrama interactivo del pipeline de datos">
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={pal.ink2} />
                </marker>
                <marker id="arrow-bull" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={pal.bullLine} />
                </marker>
              </defs>

              {/* Exchange sub-nodes */}
              {[
                { id: 'binance', label: 'Binance Futures', sub: 'fapi.binance.com', y: 14 },
                { id: 'bybit', label: 'Bybit Linear', sub: 'api.bybit.com', y: 68 },
                { id: 'okx', label: 'OKX Perpetuals', sub: 'www.okx.com/api/v5', y: 122 },
                { id: 'gate', label: 'Gate.io USDT', sub: 'api.gateio.ws', y: 176 },
                { id: 'demo', label: 'Demo Cripto', sub: 'Simulación local', y: 230 },
              ].map((src, idx) => {
                const isActive = failover === src.id;
                const isFailed =
                  (failover === 'bybit' && idx === 0) ||
                  (failover === 'okx' && idx < 2) ||
                  (failover === 'gate' && idx < 3) ||
                  (failover === 'demo' && idx < 4);
                const cy = src.y + 22;
                return (
                  <g key={src.id} className="arch-node" onClick={() => { setFailover(src.id as FailoverMode); setActiveStage('sources'); }} style={{ cursor: 'pointer' }}>
                    <path
                      d={`M 164 ${cy} C 205 ${cy}, 205 150, 248 150`}
                      fill="none"
                      stroke={isActive ? pal.bullLine : isFailed ? pal.bearLine : pal.line}
                      strokeWidth={isActive ? 2.5 : 1.3}
                      strokeDasharray={isFailed ? '4 4' : isActive ? 'none' : '2 3'}
                      opacity={isFailed ? 0.45 : isActive ? 1 : 0.6}
                    />
                    {isActive && (
                      <circle r="4" fill={pal.bullLine}>
                        <animateMotion dur="1.6s" repeatCount="indefinite" path={`M 164 ${cy} C 205 ${cy}, 205 150, 248 150`} />
                      </circle>
                    )}
                    <rect
                      x="16"
                      y={src.y}
                      width="148"
                      height="44"
                      rx="9"
                      fill={isActive ? pal.bullSoft : pal.panel2}
                      stroke={isActive ? pal.bull : isFailed ? pal.bear : pal.line}
                      strokeWidth={isActive ? 1.8 : 1}
                    />
                    <text x="28" y={src.y + 19} fill={isActive ? pal.bullInk : pal.ink} fontSize="11.5" fontWeight="700" fontFamily={FONT}>
                      {src.label}
                    </text>
                    <text x="28" y={src.y + 34} fill={isFailed ? pal.bearInk : pal.muted} fontSize="9.5" fontFamily={MONO}>
                      {isFailed ? '✕ Sin respuesta' : isActive ? '● Activo' : src.sub}
                    </text>
                  </g>
                );
              })}

              {/* Deribit node */}
              <g onClick={() => setActiveStage('sources')} style={{ cursor: 'pointer' }}>
                <path d="M 164 304 C 208 304, 212 182, 248 172" fill="none" stroke={failover === 'demo' ? pal.line : pal.ink2} strokeWidth="1.3" strokeDasharray="3 3" opacity={failover === 'demo' ? 0.35 : 0.75} />
                <rect x="16" y="285" width="148" height="38" rx="9" fill={pal.panel2} stroke={pal.line} />
                <text x="28" y="308" fill={pal.ink} fontSize="11" fontWeight="600" fontFamily={FONT}>Deribit Options (BTC/ETH)</text>
              </g>

              {/* Main pipeline stages: Engine -> Model -> Board */}
              {[
                { id: 'engine' as StageId, x: 250, y: 102, w: 146, h: 96, title: 'CryptoEngine', line1: 'Refresh 60s · 5m bars', line2: 'Cache + ETag 304', nextX: 438 },
                { id: 'model' as StageId, x: 438, y: 102, w: 146, h: 96, title: 'buildFlow()', line1: 'Build-up OI + 5 Checks', line2: 'S/R + Zona 15m', nextX: 616 },
                { id: 'board' as StageId, x: 616, y: 102, w: 128, h: 96, title: 'Tablero & API', line1: 'SVG 1680×900', line2: '/api/flow/crypto', nextX: null },
              ].map(node => {
                const active = activeStage === node.id;
                return (
                  <g key={node.id} onClick={() => setActiveStage(node.id)} style={{ cursor: 'pointer' }}>
                    {node.nextX && (
                      <>
                        <line x1={node.x + node.w} y1={150} x2={node.nextX - 4} y2={150} stroke={pal.bullLine} strokeWidth="2.2" markerEnd="url(#arrow-bull)" />
                        <circle r="4" fill={pal.bullLine}>
                          <animateMotion dur="1.4s" repeatCount="indefinite" path={`M ${node.x + node.w} 150 L ${node.nextX - 4} 150`} />
                        </circle>
                      </>
                    )}
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.w}
                      height={node.h}
                      rx="12"
                      fill={active ? pal.panel : pal.panel2}
                      stroke={active ? pal.ink : pal.line}
                      strokeWidth={active ? 2 : 1}
                    />
                    <text x={node.x + 14} y={node.y + 30} fill={pal.ink} fontSize="13.5" fontWeight="700" fontFamily={FONT}>
                      {node.title}
                    </text>
                    <text x={node.x + 14} y={node.y + 54} fill={pal.ink2} fontSize="11" fontFamily={MONO}>
                      {node.line1}
                    </text>
                    <text x={node.x + 14} y={node.y + 74} fill={pal.muted} fontSize="10.5" fontFamily={MONO}>
                      {node.line2}
                    </text>
                  </g>
                );
              })}

              {/* REST API branch */}
              <path d="M 323 198 L 323 262 L 616 262" fill="none" stroke={pal.line} strokeWidth="1.5" strokeDasharray="3 3" markerEnd="url(#arrow)" />
              <rect x="438" y="242" width="146" height="40" rx="9" fill={pal.panel2} stroke={pal.line} />
              <text x="450" y="266" fill={pal.ink2} fontSize="11" fontFamily={MONO}>GET /api/flow/crypto</text>
            </svg>
            <div className="arch-stage-pills">
              {STAGES.map(s => (
                <button
                  key={s.id}
                  type="button"
                  className={`arch-stage-btn${activeStage === s.id ? ' on' : ''}`}
                  onClick={() => setActiveStage(s.id)}
                >
                  <span className="mono">{s.step}</span> {s.title}
                </button>
              ))}
            </div>
          </div>

          <aside className="arch-detail-card">
            <div className="arch-detail-meta">
              <span>Etapa {currentStage.step}</span>
              <span aria-hidden="true">·</span>
              <span>{currentStage.subtitle}</span>
            </div>
            <h3>{currentStage.title}</h3>
            <p>{currentStage.summary}</p>
            <ul className="arch-bullets">
              {currentStage.bullets.map(b => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <div className="arch-code-ref">
              <span>Módulo fuente</span>
              <code>{currentStage.codeRef}</code>
            </div>
          </aside>
        </div>
      </section>

      {/* Module 2: Build-Up Interactive Matrix */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>02. Matriz interactiva de Build-Up (Precio vs. Open Interest)</h2>
            <p>Ajusta los deslizadores o haz clic en cualquier punto del mercado real para ver cómo el modelo distingue dinero nuevo de cierres forzados.</p>
          </div>
          <div className="arch-controls-row">
            {[
              { label: 'Long Build-up', p: 4.5, oi: 7.8 },
              { label: 'Short Covering', p: 3.4, oi: -5.2 },
              { label: 'Short Build-up', p: -4.1, oi: 6.9 },
              { label: 'Long Unwinding', p: -3.7, oi: -6.4 },
            ].map(preset => (
              <button
                key={preset.label}
                type="button"
                className="arch-tab"
                onClick={() => {
                  setSimPrice(preset.p);
                  setSimOi(preset.oi);
                  setPickedQuadAsset(null);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <svg viewBox="0 0 460 320" className="arch-svg" role="img" aria-label="Cuadrante interactivo Precio vs Open Interest">
              {/* Quadrant backgrounds */}
              <rect x="230" y="20" width="210" height="135" fill={pal.bullSoft} opacity="0.7" />
              <rect x="20" y="20" width="210" height="135" fill={pal.bullSoft} opacity="0.28" />
              <rect x="230" y="155" width="210" height="135" fill={pal.bearSoft} opacity="0.7" />
              <rect x="20" y="155" width="210" height="135" fill={pal.bearSoft} opacity="0.28" />

              {/* Axes */}
              <line x1="20" y1="155" x2="440" y2="155" stroke={pal.ink} strokeOpacity="0.35" strokeWidth="1.3" />
              <line x1="230" y1="20" x2="230" y2="290" stroke={pal.ink} strokeOpacity="0.35" strokeWidth="1.3" />

              {/* Quadrant labels */}
              <text x="430" y="38" textAnchor="end" fill={pal.bullInk} fontSize="11" fontWeight="700" fontFamily={FONT}>LONG BUILD-UP</text>
              <text x="430" y="52" textAnchor="end" fill={pal.muted} fontSize="9.5" fontFamily={MONO}>Precio + / OI + (Fresco)</text>

              <text x="30" y="38" fill={pal.bullInk} fontSize="11" fontWeight="700" fontFamily={FONT}>SHORT COVERING</text>
              <text x="30" y="52" fill={pal.muted} fontSize="9.5" fontFamily={MONO}>Precio + / OI − (Cierre)</text>

              <text x="430" y="274" textAnchor="end" fill={pal.bearInk} fontSize="11" fontWeight="700" fontFamily={FONT}>SHORT BUILD-UP</text>
              <text x="430" y="286" textAnchor="end" fill={pal.muted} fontSize="9.5" fontFamily={MONO}>Precio − / OI + (Fresco)</text>

              <text x="30" y="274" fill={pal.bearInk} fontSize="11" fontWeight="700" fontFamily={FONT}>LONG UNWINDING</text>
              <text x="30" y="286" fill={pal.muted} fontSize="9.5" fontFamily={MONO}>Precio − / OI − (Cierre)</text>

              {/* Axis captions */}
              <text x="234" y="30" fill={pal.muted} fontSize="10" fontFamily={MONO}>+Δ Precio</text>
              <text x="234" y="286" fill={pal.muted} fontSize="10" fontFamily={MONO}>−Δ Precio</text>
              <text x="436" y="149" textAnchor="end" fill={pal.muted} fontSize="10" fontFamily={MONO}>+Δ OI</text>
              <text x="24" y="149" fill={pal.muted} fontSize="10" fontFamily={MONO}>−Δ OI</text>

              {/* Live crypto dots */}
              {liveScatter.map(pt => {
                const cx = 230 + Math.max(-10, Math.min(10, pt.oiPct)) * 19;
                const cy = 155 - Math.max(-8, Math.min(8, pt.pricePct)) * 15;
                const active = pickedQuadAsset === pt.symbol;
                const fillCol = pt.side === 'bullish' ? pal.bullLine : pt.side === 'bearish' ? pal.bearLine : pal.flat;
                return (
                  <g
                    key={pt.symbol}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setSimPrice(Number(Math.max(-8, Math.min(8, pt.pricePct)).toFixed(2)));
                      setSimOi(Number(Math.max(-10, Math.min(10, pt.oiPct)).toFixed(2)));
                      setPickedQuadAsset(pt.symbol);
                    }}
                  >
                    <circle cx={cx} cy={cy} r={active ? 6 : 3.8} fill={fillCol} opacity={active ? 1 : 0.65} stroke={active ? pal.ink : 'none'} strokeWidth="1.5">
                      <title>{`${pt.symbol}: Precio ${signedPct(pt.pricePct)} · OI ${signedPct(pt.oiPct)}`}</title>
                    </circle>
                  </g>
                );
              })}

              {/* Simulated active cursor */}
              {(() => {
                const sx = 230 + Math.max(-10, Math.min(10, simOi)) * 19;
                const sy = 155 - Math.max(-8, Math.min(8, simPrice)) * 15;
                const col = buildUpResult.tone === 'bull' ? pal.bull : buildUpResult.tone === 'bear' ? pal.bear : pal.flat;
                return (
                  <g pointerEvents="none">
                    <line x1={sx} y1={155} x2={sx} y2={sy} stroke={col} strokeDasharray="3 3" strokeOpacity="0.6" />
                    <line x1={230} y1={sy} x2={sx} y2={sy} stroke={col} strokeDasharray="3 3" strokeOpacity="0.6" />
                    <circle cx={sx} cy={sy} r="10" fill={col} fillOpacity="0.2" stroke={col} strokeWidth="2" />
                    <circle cx={sx} cy={sy} r="4" fill={pal.ink} />
                  </g>
                );
              })()}
            </svg>
          </div>

          <div className="arch-detail-card">
            <div className="arch-sliders">
              <label className="arch-slider">
                <span>
                  Cambio de Precio (ΔP)
                  <b className={`mono ${simPrice >= 0 ? 'bull' : 'bear'}`}>{signedPct(simPrice)}</b>
                </span>
                <input
                  type="range"
                  min={-8}
                  max={8}
                  step={0.1}
                  value={simPrice}
                  onChange={e => {
                    setSimPrice(Number(e.target.value));
                    setPickedQuadAsset(null);
                  }}
                />
              </label>
              <label className="arch-slider">
                <span>
                  Cambio de Open Interest (ΔOI)
                  <b className="mono">{signedPct(simOi)}</b>
                </span>
                <input
                  type="range"
                  min={-10}
                  max={10}
                  step={0.1}
                  value={simOi}
                  onChange={e => {
                    setSimOi(Number(e.target.value));
                    setPickedQuadAsset(null);
                  }}
                />
              </label>
            </div>

            <div className={`arch-verdict ${buildUpResult.tone}`}>
              <div className="arch-verdict-head">
                <strong>{buildUpResult.title}</strong>
                <span className="mono">
                  {buildUpResult.fresh ? '● Participación fresca' : '○ Cierre / Neutro'}
                </span>
              </div>
              <p>{buildUpResult.desc}</p>
              {pickedQuadAsset && (
                <div className="arch-picked-note">
                  Activo real seleccionado: <b className="mono">{pickedQuadAsset}</b>
                  {onInspectAsset && (
                    <button type="button" className="arch-inline-link" onClick={() => onInspectAsset(pickedQuadAsset)}>
                      Abrir detalle →
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Dual trajectory mini SVG */}
            <div className="arch-mini-chart">
              <div className="arch-mini-head">
                <span>Trayectoria simulada en la ventana</span>
                <span className="mono">
                  <i className="arch-dot-p" /> Precio · <i className="arch-dot-oi" /> Open Interest
                </span>
              </div>
              <svg viewBox="0 0 360 88" className="arch-svg-mini">
                <line x1="8" y1="44" x2="352" y2="44" stroke={pal.line} strokeDasharray="3 3" />
                {(() => {
                  const maxAbs = Math.max(4, Math.abs(simPrice), Math.abs(simOi));
                  const toPath = (arr: number[]) =>
                    arr
                      .map((v, idx) => {
                        const x = 12 + (idx / (arr.length - 1)) * 336;
                        const y = 44 - (v / maxAbs) * 34;
                        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                  const pColor = simPrice >= 0 ? pal.bullLine : pal.bearLine;
                  return (
                    <>
                      <path d={toPath(simCurves.oiArr)} fill="none" stroke={pal.ink2} strokeWidth="2" strokeDasharray="4 3" />
                      <path d={toPath(simCurves.pArr)} fill="none" stroke={pColor} strokeWidth="2.5" />
                    </>
                  );
                })()}
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* Module 3: Conviction & Strength Simulator */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>03. Algoritmo de Fuerza (Strength) y 5 Comprobaciones</h2>
            <p>El tablero no ordena solo por porcentaje de cambio: pondera el movimiento, la convicción en OI y cuántas de las 5 comprobaciones se cumplen.</p>
          </div>
          {sampleCoins.length > 0 && (
            <div className="arch-controls-row">
              <button type="button" className={`arch-tab${selectedSymbol === '' ? ' on' : ''}`} onClick={() => setSelectedSymbol('')}>
                Simulador manual
              </button>
              {sampleCoins.map(c => (
                <button
                  key={c.symbol}
                  type="button"
                  className={`arch-tab${selectedSymbol === c.symbol ? ' on' : ''}`}
                  onClick={() => setSelectedSymbol(c.symbol)}
                >
                  {c.symbol} {signedPct(c.changePct, 1)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <div className="arch-checks-grid">
              {checkNames.map((chk, idx) => {
                const liveCheck = labAsset?.checks.find(c => c.id === chk.id);
                const isPass = labAsset ? liveCheck?.pass === true : labChecks[idx];
                const isNa = labAsset ? liveCheck?.pass == null : false;
                return (
                  <button
                    key={chk.id}
                    type="button"
                    disabled={!!labAsset}
                    className={`arch-check-row${isNa ? ' na' : isPass ? ' ok' : ' no'}`}
                    onClick={() => {
                      if (labAsset) return;
                      setLabChecks(prev => prev.map((v, i) => (i === idx ? !v : v)) as [boolean, boolean, boolean, boolean, boolean]);
                    }}
                  >
                    <span className="arch-check-icon">{isNa ? '–' : isPass ? '✓' : '✕'}</span>
                    <span className="arch-check-body">
                      <b>{chk.title}</b>
                      <span>{labAsset ? liveCheck?.note ?? chk.desc : chk.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="arch-detail-card">
            {!labAsset && (
              <div className="arch-sliders">
                <label className="arch-slider">
                  <span>
                    Percentil de Movimiento (50%)
                    <b className="mono">{labMoveRank}%</b>
                  </span>
                  <input type="range" min={0} max={100} value={labMoveRank} onChange={e => setLabMoveRank(Number(e.target.value))} />
                </label>
                <label className="arch-slider">
                  <span>
                    Percentil de Convicción OI (25%)
                    <b className="mono">{labOiRank}%</b>
                  </span>
                  <input type="range" min={0} max={100} value={labOiRank} onChange={e => setLabOiRank(Number(e.target.value))} />
                </label>
              </div>
            )}

            <div className="arch-formula-box">
              <div className="arch-formula-title">Fórmula de ordenamiento</div>
              <code className="arch-formula">
                strength = 0.50·({(effectiveMove / 100).toFixed(2)}) + 0.25·({(effectiveOi / 100).toFixed(2)}) + 0.25·({checksPassed}/{checksTotal})
              </code>
              <div className="arch-score-row">
                <div className="arch-score-big mono">{(strengthScore * 100).toFixed(1)}</div>
                <div className="arch-score-bar-wrap">
                  <div className="arch-score-bar">
                    <i style={{ width: `${(0.5 * effectiveMove).toFixed(1)}%`, background: pal.bullLine }} title="Peso del movimiento (50%)" />
                    <i style={{ width: `${(0.25 * effectiveOi).toFixed(1)}%`, background: pal.ink2 }} title="Peso de convicción OI (25%)" />
                    <i style={{ width: `${(0.25 * (checksPassed / checksTotal) * 100).toFixed(1)}%`, background: pal.bearLine }} title="Peso de comprobaciones (25%)" />
                  </div>
                  <div className="arch-score-legend">
                    <span>Movimiento (50%)</span>
                    <span>OI (25%)</span>
                    <span>Checks ({checksPassed}/{checksTotal})</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="arch-tier-box">
              <span>Ubicación resultante en el tablero</span>
              <b>{slotTier.label}</b>
              <p>{slotTier.hint}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Module 4: Spatial Anatomy & S/R Levels */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>04. Anatomía espacial del tablero y niveles S/R</h2>
            <p>Explora cómo se organiza el lienzo de 1680×900 px y cómo se calculan los soportes, resistencias y zonas de acumulación OI.</p>
          </div>
          <div className="arch-controls-row">
            <button type="button" className={`arch-tab${levelMode === 'options' ? ' on' : ''}`} onClick={() => setLevelMode('options')}>
              BTC / ETH: Muros de Opciones
            </button>
            <button type="button" className={`arch-tab${levelMode === 'volume' ? ' on' : ''}`} onClick={() => setLevelMode('volume')}>
              Altcoins: Nodos de Volumen
            </button>
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <svg viewBox="0 0 640 240" className="arch-svg" role="img" aria-label="Mapa espacial del tablero">
              {[
                { id: 'sectors' as const, x: 12, y: 18, w: 86, h: 204, label: 'Sectores', sub: '10 grupos' },
                { id: 'lines' as const, x: 114, y: 18, w: 196, h: 204, label: 'Líneas desde 0%', sub: 'Eje temporal' },
                { id: 'tunnels' as const, x: 326, y: 18, w: 84, h: 204, label: 'Túneles', sub: 'Alcista / Bajista' },
                { id: 'cards' as const, x: 426, y: 18, w: 202, h: 204, label: 'Tiles · Perfiles · Cards', sub: 'Jerarquía visual' },
              ].map(z => {
                const active = anatomyZone === z.id;
                return (
                  <g key={z.id} onMouseEnter={() => setAnatomyZone(z.id)} onClick={() => setAnatomyZone(z.id)} style={{ cursor: 'pointer' }}>
                    <rect
                      x={z.x}
                      y={z.y}
                      width={z.w}
                      height={z.h}
                      rx="10"
                      fill={active ? pal.panel : pal.panel2}
                      stroke={active ? pal.ink : pal.line}
                      strokeWidth={active ? 1.8 : 1}
                    />
                    <text x={z.x + 10} y={z.y + 22} fill={pal.ink} fontSize="11.5" fontWeight="700" fontFamily={FONT}>
                      {z.label}
                    </text>
                    <text x={z.x + 10} y={z.y + 37} fill={pal.muted} fontSize="9.5" fontFamily={MONO}>
                      {z.sub}
                    </text>
                  </g>
                );
              })}

              {/* Schematic curves inside lines -> tunnels -> cards */}
              <line x1="122" y1="120" x2="302" y2="120" stroke={pal.ink} strokeOpacity="0.35" strokeDasharray="3 3" />
              <path d="M 122 120 C 180 118, 230 62, 302 52 C 325 50, 340 66, 368 66 L 426 52" fill="none" stroke={pal.bullLine} strokeWidth="2.2" />
              <path d="M 122 120 C 175 122, 240 86, 302 82 C 325 80, 342 74, 368 74 L 426 86" fill="none" stroke={pal.bullLine} strokeWidth="1.4" opacity="0.65" />
              <path d="M 122 120 C 180 124, 235 178, 302 186 C 325 188, 340 174, 368 174 L 426 186" fill="none" stroke={pal.bearLine} strokeWidth="2.2" />
              <path d="M 122 120 L 302 120 L 426 120" fill="none" stroke={pal.flat} strokeWidth="1.5" />

              {/* Mini cards schematic on right */}
              <rect x="438" y="48" width="54" height="36" rx="5" fill={pal.bullSoft} stroke={pal.bull} strokeOpacity="0.4" />
              <rect x="500" y="48" width="46" height="58" rx="5" fill={pal.bullSoft} stroke={pal.bull} strokeOpacity="0.4" />
              <rect x="554" y="48" width="64" height="58" rx="5" fill={pal.panel} stroke={pal.bull} />
              <rect x="438" y="112" width="180" height="16" rx="8" fill={pal.panel} stroke={pal.line} />
              <rect x="438" y="138" width="54" height="36" rx="5" fill={pal.bearSoft} stroke={pal.bear} strokeOpacity="0.4" />
              <rect x="500" y="138" width="46" height="58" rx="5" fill={pal.bearSoft} stroke={pal.bear} strokeOpacity="0.4" />
              <rect x="554" y="138" width="64" height="58" rx="5" fill={pal.panel} stroke={pal.bear} />
            </svg>

            <div className="arch-anatomy-caption">
              {anatomyZone === 'sectors' && 'Sectores: agrupa las criptomonedas en 10 sectores (Majors, L1, L2, DeFi, Memes, AI, RWA, Exchange, Payments, Other) y muestra su mediana.'}
              {anatomyZone === 'lines' && 'Líneas desde 0%: normaliza cada serie al inicio de la ventana. Los valores extremos se recortan suavemente para que los outliers no aplasten el resto.'}
              {anatomyZone === 'tunnels' && 'Túneles y barra: separa las tendencias alcistas por el túnel verde, las bajistas por el túnel rojo y las laterales en la barra central.'}
              {anatomyZone === 'cards' && 'Jerarquía visual: Tiles compactos → Perfiles con distribución de volumen/opciones → Cards completas para el Top 3 de mayor fuerza.'}
            </div>
          </div>

          <div className="arch-detail-card">
            <h3>{levelMode === 'options' ? 'BTC y ETH · Muros de Opciones (Deribit)' : 'Altcoins · Nodos de Volumen y Zona OI'}</h3>
            <p>
              {levelMode === 'options'
                ? 'Para Bitcoin y Ethereum se lee el libro abierto de opciones (vencimientos ≤ 35 días). El strike con mayor Put OI por debajo del precio actúa como soporte (Put Wall) y el de mayor Call OI por encima actúa como resistencia (Call Wall).'
                : 'Para el resto de perpetuos sin mercado profundo de opciones, se construye un perfil de volumen en 36 bandas sobre las últimas 48h. Los picos locales alejados del precio actual forman los estantes de soporte y resistencia.'}
            </p>
            <div className="arch-levels-preview">
              <div className="arch-lvl-row">
                <span className="bear">Resistencia (R)</span>
                <b className="mono">
                  {levelMode === 'options'
                    ? flow?.benchmark?.resistance
                      ? `${price(flow.benchmark.resistance.price)} (${signedPct(flow.benchmark.resistance.distancePct)})`
                      : 'Call Wall más pesado sobre spot'
                    : 'Pico de volumen superior'}
                </b>
              </div>
              <div className="arch-lvl-row">
                <span>Zona de entrada (15m)</span>
                <b className="mono">
                  {flow?.benchmark?.zone
                    ? `${price(flow.benchmark.zone.low)} – ${price(flow.benchmark.zone.high)}`
                    : 'Tramo de 3 velas con mayor ΔOI a favor'}
                </b>
              </div>
              <div className="arch-lvl-row">
                <span className="bull">Soporte (S)</span>
                <b className="mono">
                  {levelMode === 'options'
                    ? flow?.benchmark?.support
                      ? `${price(flow.benchmark.support.price)} (${signedPct(flow.benchmark.support.distancePct)})`
                      : 'Put Wall más pesado bajo spot'
                    : 'Pico de volumen inferior'}
                </b>
              </div>
              {flow?.benchmark && (
                <div className="arch-lvl-row">
                  <span>Open Interest {flow.benchmark.symbol}</span>
                  <b className="mono">{compactUsd(flow.benchmark.oiValue)}</b>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
