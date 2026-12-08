import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { useI18n } from '../i18n/LocaleContext';
import type { Flow, WindowId } from '../model/flow';
import type { UniverseId } from '../model/universe';
import { buildVolumeProfile } from '../model/volumeProfile';
import { compactUsd, price, signedPct } from './format';
import { FONT, MONO } from './palette';
import { usePalette } from './usePalette';

interface Props {
  flow: Flow | null;
  windowId: WindowId;
  universe: UniverseId;
  onSelectWindow: (w: WindowId) => void;
  onSelectUniverse: (u: UniverseId) => void;
  onInspectAsset: (symbol: string) => void;
  onOpenBoard: () => void;
  onToast: (msg: string) => void;
}

type WorkflowStepId = 'scope' | 'tunnels' | 'conviction' | 'execution';
type ManualPresetId = 'healthy-bull' | 'short-cover' | 'heavy-bear' | 'tight-range';
type VpShapeId = 'balanced-d' | 'support-b' | 'resistance-p' | 'live';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function UserManual({
  flow,
  windowId,
  universe,
  onSelectWindow,
  onSelectUniverse,
  onInspectAsset,
  onOpenBoard,
}: Props) {
  const { lang } = useI18n();
  const es = lang === 'es';
  const pal = usePalette();

  // Module 1: 4-step workflow guide
  const [step, setStep] = useState<WorkflowStepId>('scope');

  // Module 2: Interactive chart and 15m arrow lab
  const [preset, setPreset] = useState<ManualPresetId>('healthy-bull');
  const [simMovePct, setSimMovePct] = useState<number>(4.8);
  const [simOiPct, setSimOiPct] = useState<number>(6.2);
  const [sim15mPct, setSim15mPct] = useState<number>(0.85);
  const [simChecks, setSimChecks] = useState<number>(4);

  // Module 3: Interactive Volume Profile lab
  const [vpShape, setVpShape] = useState<VpShapeId>('support-b');
  const [vpLiveSymbol, setVpLiveSymbol] = useState<string>('');
  const [vpHoverIdx, setVpHoverIdx] = useState<number | null>(null);

  const workflowSteps = useMemo(
    () =>
      es
        ? [
            {
              id: 'scope' as const,
              num: '01',
              title: 'Configura Ventana y Universo',
              goal: 'Define el horizonte temporal y la profundidad del radar antes de leer señales.',
              how: 'La barra superior controla dos filtros: la Ventana (24h para sesgo estructural diario, 4h para swing intradía, 1h para pulso rápido) y el Universo (Top 20 para mayor liquidez y menor ruido; Top 40/80 para rotaciones de altcoins). Los datos son siempre de OKX.',
              rules: [
                'Empieza siempre mirando 24h en Top 40 para entender si el día es comprador, vendedor o lateral.',
                'Baja a 4h o 1h únicamente cuando ya identificaste un sector líder y buscas el punto exacto de entrada.',
                'La barra de estado avisa si faltan monedas por cargar, si alguna quedó fuera por dato atrasado o si no hay datos en vivo.',
              ],
              doTxt: 'Alinea 24h + 4h antes de ejecutar en 1h o 15m.',
              dontTxt: 'No operes picos aislados de 1h que contradicen la dirección dominante de 24h.',
              refLabel: 'Ventana / Universo',
            },
            {
              id: 'tunnels' as const,
              num: '02',
              title: 'Lee la Amplitud, Sectores y Túneles desde 0%',
              goal: 'Identifica si el mercado acompaña en bloque o si el movimiento es un caso aislado.',
              how: 'El eje superior muestra dónde se ubica Bitcoin (rombo ◆) respecto al resto de perpetuos. A la izquierda, los 10 sectores (Majors, Capa 1, Capa 2, DeFi, Memes, IA, RWA, etc.) se ordenan por su mediana y su barra horizontal revela la proporción alcista/plana/bajista. En el centro, todas las trayectorias parten de 0%: los ganadores viajan por el túnel verde, los perdedores caen por el túnel rojo y quienes no superan el umbral mínimo quedan planos en la barra central.',
              rules: [
                'Cuando más del 65% de los sectores tienen mediana verde y BTC está a la derecha de 0%, prioriza setups LONG.',
                'Si el túnel verde está poblado pero BTC cae y los sectores líderes son solo Memes especulativos, reduce exposición.',
                'Pasa el cursor sobre cualquier sector en el tablero para iluminar únicamente sus líneas y tiles.',
              ],
              doTxt: 'Prioriza activos cuyo sector también esté liderando el ranking en el mismo lado.',
              dontTxt: 'Evita perseguir una moneda verde solitaria mientras 8 de 10 sectores caen con fuerza.',
              refLabel: 'Sectores · Túneles 0%',
            },
            {
              id: 'conviction' as const,
              num: '03',
              title: 'Valida Build-Up, 5 Checks y Flecha 15m',
              goal: 'Distingue entrada real de capital nuevo frente a simples cierres forzados o rebotes vacíos.',
              how: 'Cada tile concentra cuatro lecturas clave: el retorno %, el símbolo de Build-Up (punto relleno = sube el Open Interest con dinero nuevo; anillo hueco = cae el OI por cierre de posiciones), la flecha inferior derecha (↑/↓) con el impulso inmediato de los últimos 15 minutos, y al seleccionarlo obtienes los 5 Checks. Si OKX no da Open Interest para la ventana, la moneda aparece como «sin dato de OI», que no es lo mismo que neutral.',
              rules: [
                'Check 1 (OI fresco): confirma apertura real de contratos a favor del precio.',
                'Check 2 (Ventana corta) + Flecha 15m: aseguran que la tendencia no está girando ahora mismo.',
                'Check 3 (Flujo Taker) + Checks 4 y 5 (BTC y Sector): validan agresión compradora/vendedora real y respaldo sistémico.',
              ],
              doTxt: 'Busca punto relleno + al menos 4/5 checks + flecha 15m apuntando al mismo lado en la ventana elegida.',
              dontTxt: 'Desconfía de subidas con anillo hueco (short covering) cuya flecha 15m ya giró en rojo.',
              refLabel: 'Build-up · Checks',
            },
            {
              id: 'execution' as const,
              num: '04',
              title: 'Sitúa los niveles con el Perfil de Volumen y S/R',
              goal: 'Localiza dónde se ha negociado antes de decidir nada.',
              how: 'Abre el selector desplegable «Activos» (o haz clic sobre cualquier tarjeta/tile) para cargar el gráfico de velas de 5m con el Perfil de Volumen por niveles justo debajo. Ubica el POC (Point of Control), el Área de Valor 70%, la zona sombreada de entrada OI de 15m y los muros de Soporte/Resistencia. La decisión de operar, el stop y el tamaño son tuyos: la aplicación no los propone.',
              rules: [
                'Usa el Perfil de Volumen debajo del gráfico para no comprar justo contra un Nodo de Alto Volumen superior (Resistencia).',
                'Coloca el Stop fuera de la Zona OI 15m o detrás del Soporte/Resistencia estructural.',
                'Si el activo está en Rango (barra central), espera ruptura con aumento de OI > +1% o opera solo extremos S/R.',
              ],
              doTxt: 'Decide la invalidación antes de entrar y espera el cierre de la vela.',
              dontTxt: 'Nunca entres en medio de una zona vacía sin nivel de invalidación claro.',
              refLabel: 'Perfil · S/R',
            },
          ]
        : [
            {
              id: 'scope' as const,
              num: '01',
              title: 'Set Window and Universe',
              goal: 'Lock in your time horizon and market breadth before evaluating individual setups.',
              how: 'The top controls define two filters: Window (24h for structural daily bias, 4h for intraday swing, 1h for short-term momentum) and Universe (Top 20 for deepest liquidity; Top 40/80 for altcoin rotation). Data always comes from OKX.',
              rules: [
                'Always inspect 24h + Top 40 first to know whether the session is risk-on, risk-off, or compressed.',
                'Drop down to 4h or 1h only after finding sector leadership to refine execution timing.',
                'The status bar says when coins are still loading, when one is left off for old data, or when there is no live data.',
              ],
              doTxt: 'Align 24h and 4h direction before timing entries on 1h or 15m.',
              dontTxt: 'Never chase isolated 1h spikes that fight a clear opposite 24h trend.',
              refLabel: 'Window / Universe',
            },
            {
              id: 'tunnels' as const,
              num: '02',
              title: 'Read Breadth, Sectors, and 0% Tunnels',
              goal: 'See whether the broad market confirms or rejects the directional move.',
              how: 'The top spread places Bitcoin (diamond ◆) against the perpetual field. On the left, the 10 crypto sectors sort by median return with split breadth bars. In the center, all trajectories start at 0%: leaders flow through the green tunnel, laggards drop through the red tunnel, and low-movement coins stay on the flat bar.',
              rules: [
                'When >65% of sectors lean green and BTC sits right of 0%, focus primarily on LONG setups.',
                'When winners are isolated to speculative memes while BTC bleeds, keep risk smaller.',
                'Hover any sector row on the board to isolate its curves and tiles instantly.',
              ],
              doTxt: 'Favor movers whose crypto sector is also ranking strongly on the same side.',
              dontTxt: 'Avoid chasing a lone green outlier when almost every sector is bleeding.',
              refLabel: 'Sectors · 0% Tunnels',
            },
            {
              id: 'conviction' as const,
              num: '03',
              title: 'Verify Build-Up, 5 Checks & 15m Arrow',
              goal: 'Separate fresh capital inflows from short-lived position covering.',
              how: 'Each tile encodes four signals: window % change, Build-Up regime (filled dot = fresh contracts opening with OI +; hollow ring = contracts closing with OI −), the bottom-right ↑/↓ arrow for immediate 15-minute direction, and selecting a coin reveals its 5 checks. If OKX gives no open interest for the window the coin reads “no open interest data”, which is not the same as neutral.',
              rules: [
                'Check 1 (Fresh OI) validates that new leveraged money backs the move.',
                'Check 2 (Short confirm) + 15m Arrow verify momentum is active right now, not fading.',
                'Check 3 (Taker flow) + Checks 4 & 5 (BTC & Sector) confirm aggressive market orders and broad alignment.',
              ],
              doTxt: 'Look for a filled dot + 4/5+ checks + aligned 15m arrow on the chosen window.',
              dontTxt: 'Be careful on hollow-ring rallies (short covering) whose 15m arrow just turned down.',
              refLabel: 'Build-up · Checks',
            },
            {
              id: 'execution' as const,
              num: '04',
              title: 'Locate levels with Volume Profile & S/R',
              goal: 'See where volume traded before deciding anything.',
              how: 'Pick any asset from the topbar «Assets» dropdown or click its tile to open the 5m candle chart with the Volume Profile indicator directly below it. Locate the POC (Point of Control), 70% Value Area, shaded 15m OI zone, and Support/Resistance walls. The decision to trade, the stop and the size are yours: the app proposes none.',
              rules: [
                'Check the Volume Profile below the chart so you never buy directly into a heavy upper High-Volume Node.',
                'Place invalidation stops beyond the 15m OI Zone or structural Support/Resistance.',
                'In Rangebound regimes, wait for an OI breakout (> +1%) or trade outer range boundaries only.',
              ],
              doTxt: 'Set your invalidation before entering and wait for the candle to close.',
              dontTxt: 'Never enter mid-range without a nearby Volume Node or S/R stop anchor.',
              refLabel: 'Profile · S/R',
            },
          ],
    [es],
  );

  const activeWorkflow = workflowSteps.find(w => w.id === step) ?? workflowSteps[0];

  // Apply Module 2 preset
  const applyPreset = (id: ManualPresetId) => {
    setPreset(id);
    if (id === 'healthy-bull') {
      setSimMovePct(5.4);
      setSimOiPct(7.2);
      setSim15mPct(0.95);
      setSimChecks(5);
    } else if (id === 'short-cover') {
      setSimMovePct(4.1);
      setSimOiPct(-4.8);
      setSim15mPct(-0.42);
      setSimChecks(2);
    } else if (id === 'heavy-bear') {
      setSimMovePct(-5.8);
      setSimOiPct(6.6);
      setSim15mPct(-0.88);
      setSimChecks(4);
    } else {
      setSimMovePct(0.28);
      setSimOiPct(0.4);
      setSim15mPct(0.11);
      setSimChecks(2);
    }
  };

  // Simulated candle series for Module 2
  const labEval = useMemo(() => {
    const isRange = Math.abs(simMovePct) < 0.7;
    const side: 'bull' | 'bear' | 'flat' = isRange ? 'flat' : simMovePct > 0 ? 'bull' : 'bear';
    const fresh = !isRange && simOiPct > 0.3;
    const aligned15m = isRange
      ? Math.abs(sim15mPct) < 0.45
      : simMovePct > 0
        ? sim15mPct > 0
        : sim15mPct < 0;

    const buildLabel = isRange
      ? es ? 'Neutro / Consolidación en rango' : 'Neutral / Range consolidation'
      : simMovePct > 0
        ? fresh
          ? es ? 'Acumulación larga (Dinero nuevo)' : 'Long build-up (Fresh capital)'
          : es ? 'Recompra de cortos (Sin dinero nuevo)' : 'Short covering (Unwinding)'
        : fresh
          ? es ? 'Acumulación corta (Presión nueva)' : 'Short build-up (Fresh pressure)'
          : es ? 'Liquidación de largos (Reducción OI)' : 'Long unwinding (OI contraction)';

    const regimeText = isRange
      ? es ? 'Fuerza en Rango' : 'Rangebound Strength'
      : side === 'bull'
        ? es ? 'Tendencia Alcista' : 'Bullish Trend'
        : es ? 'Tendencia Bajista' : 'Bearish Trend';

    const advice = isRange
      ? es
        ? 'Mercado lateral comprimido. Espera ruptura confirmada con incremento de OI o opera solo extremos S/R.'
        : 'Compressed sideways tape. Wait for OI expansion breakout or trade only outer S/R bounds.'
      : fresh && aligned15m && simChecks >= 4
        ? es
          ? 'Señal de alta calidad: tendencia respaldada por OI nuevo, mayoría de checks y flecha 15m a favor.'
          : 'High-conviction signal: trend backed by fresh OI, strong checks, and aligned 15m momentum.'
        : !fresh
          ? es
            ? 'Precaución: el movimiento ocurre reduciendo OI (cierres). Riesgo elevado de agotamiento en resistencia/soporte.'
            : 'Caution: move is fueled by position closing (falling OI). High risk of stalling at S/R walls.'
          : es
            ? 'Divergencia en 15m: la tendencia macro sigue viva, pero los últimos 15 minutos muestran toma de beneficios.'
            : '15m divergence: macro direction holds, but the last 15 minutes show short-term pullback/exhaustion.';

    const bars: Array<{ o: number; h: number; l: number; c: number }> = [];
    let cur = 100;
    for (let i = 0; i < 16; i++) {
      const isTail = i >= 12;
      const stepDrift = isTail ? sim15mPct / 4 : (simMovePct - sim15mPct) / 12;
      const jitter = Math.sin(i * 1.9 + simOiPct) * 0.22;
      const o = cur;
      const c = cur + stepDrift + jitter * 0.4;
      const h = Math.max(o, c) + 0.35 + Math.abs(jitter);
      const l = Math.min(o, c) - 0.35 - Math.abs(jitter) * 0.8;
      bars.push({ o, h, l, c });
      cur = c;
    }

    return { isRange, side, fresh, aligned15m, buildLabel, regimeText, advice, bars };
  }, [simMovePct, simOiPct, sim15mPct, simChecks, es]);

  // Module 3: Volume Profile Lab (synthetic archetypes OR live asset)
  const vpLiveAsset = useMemo(() => {
    if (!flow) return null;
    if (vpLiveSymbol) {
      const found = flow.assets.find(a => a.symbol === vpLiveSymbol);
      if (found) return found;
    }
    return flow.benchmark ?? flow.assets[0] ?? null;
  }, [flow, vpLiveSymbol]);

  const vpLab = useMemo(() => {
    if (vpShape === 'live' && vpLiveAsset) {
      const prof = buildVolumeProfile(vpLiveAsset.candles, 22);
      if (prof) {
        return {
          title: `${vpLiveAsset.symbol} · ${es ? 'Perfil de Volumen en vivo' : 'Live Volume Profile'}`,
          spot: vpLiveAsset.price,
          sup: vpLiveAsset.support?.price ?? prof.valPrice,
          res: vpLiveAsset.resistance?.price ?? prof.vahPrice,
          prof,
          explain: es
            ? `Lectura real sobre las velas de 5m de ${vpLiveAsset.symbol}: el POC en ${price(prof.pocPrice)} marca la zona de mayor intercambio acumulado; el Área de Valor 70% (${price(prof.valPrice)} – ${price(prof.vahPrice)}) concentra el equilibrio principal del mercado.`
            : `Live 5m candle volume distribution for ${vpLiveAsset.symbol}: POC at ${price(prof.pocPrice)} highlights peak transacted liquidity, while the 70% Value Area (${price(prof.valPrice)} – ${price(prof.vahPrice)}) marks fair value.`,
          usage: es
            ? 'Si el precio cotiza por encima del POC y del Área de Valor, el POC suele funcionar como soporte de retesteo. Si rompe un Nodo de Bajo Volumen (barras bajas), el desplazamiento tiende a acelerarse hasta el siguiente nodo alto.'
            : 'When spot holds above POC and the Value Area, POC acts as pullback support. Breaking across a Low-Volume Node (short bars) often accelerates price swiftly to the next high-volume shelf.',
        };
      }
    }

    // Build synthetic candles producing D-shape, b-shape (support base), or P-shape (resistance top)
    const count = 48;
    const base = 100;
    const syntheticCandles = Array.from({ length: count }, (_, i) => {
      const t = Date.now() - (count - i) * 300_000;
      let mid = base;
      let vol = 100;
      if (vpShape === 'balanced-d') {
        mid = base + Math.sin(i * 0.45) * 2.2;
        vol = 350 - Math.abs(mid - base) * 95;
      } else if (vpShape === 'support-b') {
        mid = i < 32 ? base - 1.8 + Math.sin(i * 0.6) * 0.7 : base - 1.4 + ((i - 32) / 16) * 4.2;
        vol = mid < base - 0.5 ? 420 : 120;
      } else {
        mid = i < 16 ? base - 2.4 + (i / 16) * 4.2 : base + 1.8 + Math.sin(i * 0.6) * 0.7;
        vol = mid > base + 0.5 ? 420 : 120;
      }
      const o = mid - 0.25;
      const c = vpShape === 'support-b' && i > 30 ? mid + 0.35 : vpShape === 'resistance-p' && i > 20 ? mid - 0.3 : mid + 0.2;
      return {
        t,
        o,
        c,
        h: Math.max(o, c) + 0.55,
        l: Math.min(o, c) - 0.55,
        v: Math.max(40, vol),
      };
    });
    const prof = buildVolumeProfile(syntheticCandles, 22)!;
    const spot = vpShape === 'support-b' ? base + 1.9 : vpShape === 'resistance-p' ? base + 1.4 : base + 0.2;
    const sup = prof.valPrice;
    const res = prof.vahPrice;

    const meta =
      vpShape === 'balanced-d'
        ? {
            title: es ? 'Perfil Tipo «D» · Equilibrio y Rango' : '«D» Shape Profile · Balanced Range',
            explain: es
              ? 'La mayor densidad de volumen se agrupa en el centro formando una campana simétrica (POC en el medio). Compradores y vendedores están de acuerdo en el precio justo.'
              : 'Most volume clusters smoothly around the middle (central POC), signaling fair-value agreement between buyers and sellers.',
            usage: es
              ? 'Opera reversiones desde los bordes del Área de Valor (VAL como soporte / VAH como resistencia) hacia el POC central, o espera salida direccional limpia fuera del Área de Valor.'
              : 'Fade moves from Value Area extremes (VAL support / VAH resistance) back toward the central POC, or wait for a high-OI break outside VA.',
          }
        : vpShape === 'support-b'
          ? {
              title: es ? 'Perfil Tipo «b» · Acumulación en Base (Soporte Fuerte)' : '«b» Shape Profile · Base Accumulation (Strong Support)',
              explain: es
                ? 'Gran concentración de volumen en la zona inferior (POC abajo) seguida de una salida al alza con barras más estrechas (LVN arriba). Indica absorción compradora o capitulación seguida de impulso.'
                : 'Heavy volume packed into the lower floor (low POC) followed by an upward push through thinner LVN levels. Signals strong demand absorption at the base.',
              usage: es
                ? 'La parte superior del nodo inferior (VAH/POC) se convierte en soporte clave para entradas LONG en retroceso; mientras el precio se mantenga encima, los vendedores quedan atrapados abajo.'
                : 'The upper shelf of the lower volume cluster becomes prime pullback LONG support; as long as spot stays above POC, lower shorts are trapped.',
            }
          : {
              title: es ? 'Perfil Tipo «P» · Techo de Distribución (Resistencia Fuerte)' : '«P» Shape Profile · Upper Distribution (Resistance)',
              explain: es
                ? 'El volumen se apila en la parte superior tras un rally previo, generando un POC alto donde las ventas absorben la demanda entrante.'
                : 'Volume stacks near the upper highs after an advance, forming an elevated POC where supply absorbs incoming demand.',
              usage: es
                ? 'Si el precio pierde el POC superior y entra en el vacío inferior (LVN), suele caer rápido hacia la base previa. El techo del cluster actúa como resistencia para setups SHORT si la flecha 15m gira negativa.'
                : 'If price slips below the high POC into the thin LVN air pocket below, declines accelerate quickly. The upper cluster acts as SHORT resistance once 15m flips down.',
            };

    return { ...meta, spot, sup, res, prof };
  }, [vpShape, vpLiveAsset, es]);

  return (
    <div className="manual">
      {/* Hero Banner */}
      <section className="manual-hero">
        <div className="manual-hero-copy">
          <p className="arch-kicker">{es ? 'Manual de usuario' : 'User manual'}</p>
          <h1>{es ? 'Cómo leer el radar y el perfil de volumen' : 'How to read the radar and the volume profile'}</h1>
          <p className="arch-lead">
            {es
              ? 'El radar mira perpetuos USDT de OKX con velas de 5 minutos ya cerradas. Es una herramienta de lectura: no da órdenes ni calcula probabilidades de acierto.'
              : 'The radar watches OKX USDT perpetuals using closed 5-minute candles. It is a reading tool: it gives no orders and computes no odds of success.'}
          </p>
        </div>
        <div className="manual-hero-side">
          <button type="button" className="arch-cta" onClick={onOpenBoard}>
            {es ? 'Ir al tablero en vivo →' : 'Open live board →'}
          </button>
        </div>
      </section>

      {/* Module 01: 4-Step Operational Workflow */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '01. Cómo usar la aplicación paso a paso (Flujo en 4 fases)' : '01. Step-by-Step Workflow (4 Phases)'}</h2>
            <p>
              {es
                ? 'Haz clic en cualquier fase del diagrama interactivo para leer las reglas operativas completas, qué revisar primero y qué trampas evitar.'
                : 'Click any phase in the interactive diagram for detailed operational rules, checklist steps, and common pitfalls to avoid.'}
            </p>
          </div>
          <div className="arch-controls-row">
            {workflowSteps.map(s => (
              <button
                key={s.id}
                type="button"
                className={`arch-tab${step === s.id ? ' on' : ''}`}
                onClick={() => setStep(s.id)}
              >
                {s.num}. {s.refLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <svg viewBox="0 0 740 245" className="arch-svg" role="img" aria-label={es ? 'Diagrama interactivo del flujo de uso' : 'Interactive usage workflow diagram'}>
              <defs>
                <marker id="man-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={pal.ink2} />
                </marker>
              </defs>

              {workflowSteps.map((s, i) => {
                const x = 16 + i * 182;
                const y = 26;
                const w = 160;
                const h = 132;
                const active = step === s.id;
                return (
                  <g key={s.id} onClick={() => setStep(s.id)} style={{ cursor: 'pointer' }}>
                    {i < 3 && (
                      <>
                        <line x1={x + w + 2} y1={92} x2={x + 178} y2={92} stroke={active ? pal.bullLine : pal.line} strokeWidth={active ? 2 : 1.4} markerEnd="url(#man-arrow)" />
                        {active && (
                          <circle r="3.8" fill={pal.bullLine}>
                            <animateMotion dur="1.2s" repeatCount="indefinite" path={`M ${x + w + 2} 92 L ${x + 178} 92`} />
                          </circle>
                        )}
                      </>
                    )}
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx="11"
                      fill={active ? pal.panel : pal.panel2}
                      stroke={active ? pal.ink : pal.line}
                      strokeWidth={active ? 2 : 1}
                    />
                    <text x={x + 14} y={y + 26} fill={active ? pal.bullInk : pal.muted} fontSize="11" fontWeight="700" fontFamily={MONO}>
                      {es ? `FASE ${s.num}` : `PHASE ${s.num}`}
                    </text>
                    <text x={x + 14} y={y + 52} fill={pal.ink} fontSize="12.5" fontWeight="700" fontFamily={FONT}>
                      {s.refLabel.split(' · ')[0]}
                    </text>
                    <text x={x + 14} y={y + 70} fill={pal.ink2} fontSize="10.5" fontFamily={FONT}>
                      {s.refLabel.split(' · ')[1] ?? (es ? 'Control clave' : 'Key control')}
                    </text>
                    <rect
                      x={x + 14}
                      y={y + 92}
                      width={w - 28}
                      height={26}
                      rx="6"
                      fill={active ? pal.bullSoft : pal.panel}
                      stroke={active ? pal.bull : pal.line}
                      strokeWidth="1"
                    />
                    <text x={x + w / 2} y={y + 109} textAnchor="middle" fill={active ? pal.bullInk : pal.muted} fontSize="10.5" fontWeight="700" fontFamily={MONO}>
                      {active ? (es ? 'ACTIVO' : 'ACTIVE') : (es ? 'Ver guía' : 'Inspect')}
                    </text>
                  </g>
                );
              })}

              <rect x="16" y="178" width="708" height="50" rx="10" fill={pal.panel} stroke={pal.line} />
              <text x="32" y="199" fill={pal.muted} fontSize="10.5" fontWeight="600" fontFamily={FONT}>
                {es ? 'CONTEXTO ACTUAL DEL TABLERO' : 'CURRENT BOARD CONTEXT'}
              </text>
              <text x="32" y="216" fill={pal.ink} fontSize="12" fontWeight="700" fontFamily={MONO}>
                {`Window: ${windowId}  ·  Universe: ${universe.toUpperCase()}  ·  OKX  ·  BTC: ${flow?.benchmark ? signedPct(flow.benchmark.changePct) : '—'}`}
              </text>
            </svg>

            <div className="manual-quick-actions">
              <span>{es ? 'Aplicar al tablero en vivo:' : 'Apply to live board:'}</span>
              <button type="button" className={`arch-tab${windowId === '24h' ? ' on' : ''}`} onClick={() => onSelectWindow('24h')}>24h</button>
              <button type="button" className={`arch-tab${windowId === '4h' ? ' on' : ''}`} onClick={() => onSelectWindow('4h')}>4h</button>
              <button type="button" className={`arch-tab${windowId === '1h' ? ' on' : ''}`} onClick={() => onSelectWindow('1h')}>1h</button>
              <button type="button" className={`arch-tab${universe === 'top20' ? ' on' : ''}`} onClick={() => onSelectUniverse('top20')}>Top 20</button>
              <button type="button" className={`arch-tab${universe === 'top80' ? ' on' : ''}`} onClick={() => onSelectUniverse('top80')}>Top 80</button>
            </div>
          </div>

          <aside className="arch-detail-card">
            <div className="arch-detail-meta">
              <span>{es ? `Fase ${activeWorkflow.num}` : `Phase ${activeWorkflow.num}`}</span>
              <span aria-hidden="true">·</span>
              <span>{activeWorkflow.refLabel}</span>
            </div>
            <h3>{activeWorkflow.title}</h3>
            <p><strong>{activeWorkflow.goal}</strong></p>
            <p>{activeWorkflow.how}</p>
            <ul className="arch-bullets">
              {activeWorkflow.rules.map(r => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <div className="manual-do-dont">
              <div className="manual-do">
                <span><CheckCircle2 size={14} aria-hidden="true" /> {es ? 'Haz esto' : 'Do this'}</span>
                <p>{activeWorkflow.doTxt}</p>
              </div>
              <div className="manual-dont">
                <span>{es ? '✕ Evita esto' : '✕ Avoid this'}</span>
                <p>{activeWorkflow.dontTxt}</p>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* Module 02: Interactive Chart and 15m Arrow Simulator */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '02. Anatomía del gráfico y flecha 15m' : '02. Chart Anatomy & 15m Arrow'}</h2>
            <p>
              {es
                ? 'Explora cómo se combinan las velas de 5m, la zona OI 15m y la flecha direccional de 15m.'
                : 'Explore how 5m candles, the 15m OI zone and the 15m directional arrow work together.'}
            </p>
          </div>
          <div className="arch-controls-row">
            {([
              { id: 'healthy-bull', label: es ? 'Alcista sano' : 'Healthy Bull' },
              { id: 'short-cover', label: es ? 'Trampa Short Cover' : 'Short Cover Trap' },
              { id: 'heavy-bear', label: es ? 'Bajista fuerte' : 'Heavy Bear' },
              { id: 'tight-range', label: es ? 'En rango' : 'Tight Range' },
            ] as const).map(p => (
              <button
                key={p.id}
                type="button"
                className={`arch-tab${preset === p.id ? ' on' : ''}`}
                onClick={() => applyPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <svg viewBox="0 0 640 270" className="arch-svg" role="img" aria-label={es ? 'Simulador interactivo de velas y niveles' : 'Interactive candle and level simulator'}>
              {(() => {
                const lo = Math.min(...labEval.bars.map(b => b.l)) - 0.6;
                const hi = Math.max(...labEval.bars.map(b => b.h)) + 0.6;
                const yOf = (v: number) => 36 + (1 - (v - lo) / Math.max(1, hi - lo)) * 185;
                const resVal = hi - 0.35;
                const supVal = lo + 0.35;
                const zTop = Math.min(resVal, labEval.bars[11].h + 0.25);
                const zBot = Math.max(supVal, labEval.bars[10].l - 0.25);
                const zy1 = Math.min(yOf(zTop), yOf(zBot));
                const zy2 = Math.max(yOf(zTop), yOf(zBot));

                return (
                  <>
                    <line x1="20" y1={yOf(resVal)} x2="520" y2={yOf(resVal)} stroke={pal.bearLine} strokeDasharray="4 4" strokeWidth="1.4" />
                    <text x="526" y={yOf(resVal) + 4} fill={pal.bearInk} fontSize="10.5" fontWeight="700" fontFamily={MONO}>
                      {es ? 'Resistencia (R)' : 'Resistance (R)'}
                    </text>

                    <line x1="20" y1={yOf(supVal)} x2="520" y2={yOf(supVal)} stroke={pal.bullLine} strokeDasharray="4 4" strokeWidth="1.4" />
                    <text x="526" y={yOf(supVal) + 4} fill={pal.bullInk} fontSize="10.5" fontWeight="700" fontFamily={MONO}>
                      {es ? 'Soporte (S)' : 'Support (S)'}
                    </text>

                    <rect x="24" y={zy1} width="490" height={Math.max(12, zy2 - zy1)} fill={pal.ink} fillOpacity="0.08" rx="4" />
                    <text x="526" y={(zy1 + zy2) / 2 + 4} fill={pal.ink2} fontSize="10" fontWeight="600" fontFamily={MONO}>
                      {es ? 'Zona OI 15m' : '15m OI Zone'}
                    </text>

                    <rect x="384" y="24" width="132" height="206" rx="8" fill="none" stroke={pal.ink2} strokeDasharray="3 3" opacity="0.55" />
                    <text x="450" y="244" textAnchor="middle" fill={pal.ink2} fontSize="10" fontWeight="700" fontFamily={MONO}>
                      {es ? 'Tramo 15m (Flecha)' : '15m Window (Arrow)'}
                    </text>

                    {labEval.bars.map((b, idx) => {
                      const cx = 36 + idx * 30;
                      const up = b.c >= b.o;
                      const col = up ? pal.bullLine : pal.bearLine;
                      const yTop = yOf(Math.max(b.o, b.c));
                      const yBot = yOf(Math.min(b.o, b.c));
                      return (
                        <g key={idx}>
                          <line x1={cx} y1={yOf(b.h)} x2={cx} y2={yOf(b.l)} stroke={col} strokeWidth="1.8" />
                          <rect x={cx - 6} y={yTop} width="12" height={Math.max(3, yBot - yTop)} rx="1.5" fill={col} />
                        </g>
                      );
                    })}

                    <g transform="translate(24, 14)">
                      <circle cx="8" cy="8" r="5" fill={labEval.fresh ? (labEval.side === 'bear' ? pal.bearLine : pal.bullLine) : 'none'} stroke={labEval.side === 'bear' ? pal.bearLine : pal.bullLine} strokeWidth="2" />
                      <text x="20" y="12" fill={pal.ink} fontSize="11" fontWeight="700" fontFamily={FONT}>
                        {labEval.fresh
                          ? es ? 'Punto relleno = Nuevos contratos (OI +)' : 'Filled dot = Fresh contracts (OI +)'
                          : es ? 'Anillo hueco = Cierre / Neutro (OI ≤ 0)' : 'Hollow ring = Closing / Neutral (OI ≤ 0)'}
                      </text>
                    </g>
                  </>
                );
              })()}
            </svg>

            <div className="manual-tile-preview">
              <div className={`manual-sim-tile ${labEval.side}`}>
                <div className="manual-sim-top">
                  <b>SIM-PERP</b>
                  <span className="mono">{signedPct(simMovePct)}</span>
                </div>
                <div className="manual-sim-bot">
                  <span>
                    <i className={`manual-bu-dot ${labEval.fresh ? 'fresh' : 'cover'} ${labEval.side}`} />
                    {labEval.buildLabel.split(' (')[0]}
                  </span>
                  <span className={`manual-15m-badge ${sim15mPct >= 0 ? 'bull' : 'bear'}`}>
                    {sim15mPct > 0.05 ? <ArrowUpRight size={13} /> : sim15mPct < -0.05 ? <ArrowDownRight size={13} /> : <ArrowRight size={13} />}
                    <span className="mono">15m {signedPct(sim15mPct)}</span>
                  </span>
                </div>
              </div>

            </div>
          </div>

          <div className="arch-detail-card">
            <div className="arch-sliders">
              <label className="arch-slider">
                <span>
                  {es ? 'Variación en Ventana (Precio)' : 'Window Return (Price)'}
                  <b className={`mono ${simMovePct >= 0 ? 'bull' : 'bear'}`}>{signedPct(simMovePct)}</b>
                </span>
                <input type="range" min={-8} max={8} step={0.1} value={simMovePct} onChange={e => setSimMovePct(Number(e.target.value))} />
              </label>
              <label className="arch-slider">
                <span>
                  {es ? 'Cambio de Open Interest (ΔOI)' : 'Open Interest Change (ΔOI)'}
                  <b className="mono">{signedPct(simOiPct)}</b>
                </span>
                <input type="range" min={-9} max={9} step={0.1} value={simOiPct} onChange={e => setSimOiPct(Number(e.target.value))} />
              </label>
              <label className="arch-slider">
                <span>
                  {es ? 'Impulso reciente 15m (Flecha ↑/↓)' : 'Immediate 15m Impulse (Arrow ↑/↓)'}
                  <b className={`mono ${sim15mPct >= 0 ? 'bull' : 'bear'}`}>{signedPct(sim15mPct)}</b>
                </span>
                <input type="range" min={-2} max={2} step={0.05} value={sim15mPct} onChange={e => setSim15mPct(Number(e.target.value))} />
              </label>
              <label className="arch-slider">
                <span>
                  {es ? 'Checks de Convicción cumplidos' : 'Conviction Checks Held'}
                  <b className="mono">{simChecks} / 5</b>
                </span>
                <input type="range" min={0} max={5} step={1} value={simChecks} onChange={e => setSimChecks(Number(e.target.value))} />
              </label>
            </div>

            <div className={`arch-verdict ${labEval.side}`}>
              <div className="arch-verdict-head">
                <strong>{labEval.buildLabel}</strong>
              </div>
              <p>{labEval.advice}</p>
            </div>

          </div>
        </div>
      </section>

      {/* Module 03: Interactive Volume Profile Indicator Guide */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '03. Perfil de Volumen por Precio (POC, Área de Valor 70% y S/R)' : '03. Price Volume Profile Indicator (POC, 70% Value Area & S/R)'}</h2>
            <p>
              {es
                ? 'Debajo del gráfico de velas verás la densidad de volumen operado en cada nivel de precio. Cambia de estructura o inspecciona un activo en vivo para entender dónde se concentran los soportes y resistencias.'
                : 'Directly below the main candle chart sits the Volume Profile histogram. Switch structural shapes or inspect a live coin to locate POC, Value Area, and Support/Resistance nodes.'}
            </p>
          </div>
          <div className="arch-controls-row">
            {([
              { id: 'support-b', label: es ? 'Base Soporte (b)' : 'Support Base (b)' },
              { id: 'balanced-d', label: es ? 'Rango Balanceado (D)' : 'Balanced Range (D)' },
              { id: 'resistance-p', label: es ? 'Techo Resistencia (P)' : 'Resistance Top (P)' },
              ...(flow ? [{ id: 'live' as const, label: es ? 'Dato en vivo' : 'Live Market' }] : []),
            ] as const).map(item => (
              <button
                key={item.id}
                type="button"
                className={`arch-tab${vpShape === item.id ? ' on' : ''}`}
                onClick={() => {
                  setVpShape(item.id);
                  setVpHoverIdx(null);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            {vpShape === 'live' && flow && (
              <div className="manual-quick-actions" style={{ paddingTop: 0 }}>
                <span>{es ? 'Activo en vivo:' : 'Live coin:'}</span>
                <select
                  className="trading-select"
                  value={vpLiveAsset?.symbol ?? ''}
                  onChange={e => {
                    setVpLiveSymbol(e.target.value);
                    setVpHoverIdx(null);
                  }}
                >
                  {flow.assets.slice(0, 25).map(a => (
                    <option key={a.symbol} value={a.symbol}>
                      {a.symbol} · {a.name} ({signedPct(a.changePct)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <svg
              viewBox="0 0 640 205"
              className="arch-svg"
              role="img"
              aria-label={vpLab.title}
              onMouseLeave={() => setVpHoverIdx(null)}
            >
              {(() => {
                const { prof, spot, sup, res } = vpLab;
                const padL = 16;
                const padR = 16;
                const padT = 26;
                const padB = 26;
                const plotW = 640 - padL - padR;
                const plotH = 205 - padT - padB;
                const step = plotW / prof.bins.length;
                const barW = Math.max(8, step - 3);
                const xOf = (p: number) => padL + clamp((p - prof.lo) / Math.max(1e-9, prof.hi - prof.lo), 0, 1) * plotW;

                const valX = xOf(prof.valPrice);
                const vahX = xOf(prof.vahPrice);
                const pocX = xOf(prof.pocPrice);
                const spotX = xOf(spot);
                const supX = xOf(sup);
                const resX = xOf(res);

                return (
                  <>
                    {/* 70% Value Area band */}
                    <rect x={valX} y={padT} width={Math.max(4, vahX - valX)} height={plotH} fill={pal.ink} fillOpacity="0.06" rx="4" />
                    <text x={(valX + vahX) / 2} y={padT + 14} textAnchor="middle" fill={pal.muted} fontSize="10" fontWeight="700" fontFamily={MONO}>
                      {es ? 'ÁREA DE VALOR 70%' : '70% VALUE AREA'}
                    </text>

                    <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke={pal.line} />

                    {prof.bins.map((b, i) => {
                      const x = padL + i * step + (step - barW) / 2;
                      const h = Math.max(4, (b.pctOfMax / 100) * (plotH - 18));
                      const buyFrac = b.totalVol > 0 ? b.upVol / b.totalVol : 0.5;
                      const buyH = h * buyFrac;
                      const sellH = h - buyH;
                      const yTop = padT + plotH - h;
                      const isHot = vpHoverIdx === i;
                      const op = b.isPoc ? 0.96 : b.inVa ? 0.78 : 0.38;

                      return (
                        <g
                          key={b.index}
                          style={{ cursor: 'crosshair' }}
                          onMouseEnter={() => setVpHoverIdx(i)}
                        >
                          <rect x={padL + i * step} y={padT} width={step} height={plotH} fill="transparent" />
                          {sellH > 0.5 && <rect x={x} y={yTop} width={barW} height={sellH} rx="2" fill={pal.bearLine} fillOpacity={isHot ? 1 : op} />}
                          {buyH > 0.5 && <rect x={x} y={yTop + sellH} width={barW} height={buyH} rx="2" fill={pal.bullLine} fillOpacity={isHot ? 1 : op} />}
                          {(b.isPoc || isHot) && (
                            <rect x={x - 1} y={yTop - 1} width={barW + 2} height={h + 2} rx="2.5" fill="none" stroke={pal.ink} strokeWidth={isHot ? 1.7 : 1.2} />
                          )}
                        </g>
                      );
                    })}

                    <line x1={supX} y1={padT} x2={supX} y2={padT + plotH} stroke={pal.bullLine} strokeDasharray="3 3" strokeWidth="1.5" />
                    <text x={supX} y={padT - 7} textAnchor="middle" fill={pal.bullInk} fontSize="10.5" fontWeight="800" fontFamily={MONO}>S</text>

                    <line x1={resX} y1={padT} x2={resX} y2={padT + plotH} stroke={pal.bearLine} strokeDasharray="3 3" strokeWidth="1.5" />
                    <text x={resX} y={padT - 7} textAnchor="middle" fill={pal.bearInk} fontSize="10.5" fontWeight="800" fontFamily={MONO}>R</text>

                    <line x1={pocX} y1={padT} x2={pocX} y2={padT + plotH} stroke={pal.ink} strokeDasharray="2 2" strokeWidth="1.4" />
                    <text x={pocX} y={padT - 7} textAnchor="middle" fill={pal.ink} fontSize="10.5" fontWeight="800" fontFamily={MONO}>POC</text>

                    <line x1={spotX} y1={padT} x2={spotX} y2={padT + plotH} stroke={pal.bench} strokeWidth="2" />
                    <circle cx={spotX} cy={padT + plotH} r="3.5" fill={pal.bench} />

                    <text x={padL} y={197} fill={pal.muted} fontSize="10" fontFamily={MONO}>{price(prof.lo)}</text>
                    <text x={spotX} y={197} textAnchor="middle" fill={pal.ink} fontSize="10.5" fontWeight="700" fontFamily={MONO}>
                      {es ? 'Actual' : 'Spot'} {price(spot)}
                    </text>
                    <text x={padL + plotW} y={197} textAnchor="end" fill={pal.muted} fontSize="10" fontFamily={MONO}>{price(prof.hi)}</text>
                  </>
                );
              })()}
            </svg>

            <div className="arch-anatomy-caption mono">
              {vpHoverIdx != null && vpLab.prof.bins[vpHoverIdx] ? (
                <>
                  {`${price(vpLab.prof.bins[vpHoverIdx].low)} – ${price(vpLab.prof.bins[vpHoverIdx].high)} · `}
                  {`${es ? 'Densidad' : 'Density'}: ${vpLab.prof.bins[vpHoverIdx].pctOfTotal.toFixed(1)}% (${compactUsd(vpLab.prof.bins[vpHoverIdx].totalVol)}) · `}
                  {vpLab.prof.bins[vpHoverIdx].isPoc
                    ? 'POC'
                    : vpLab.prof.bins[vpHoverIdx].isHvn
                      ? 'HVN (Nodo Alto)'
                      : vpLab.prof.bins[vpHoverIdx].inVa
                        ? 'Área Valor 70%'
                        : 'LVN (Nodo Bajo)'}
                </>
              ) : (
                es
                  ? `POC: ${price(vpLab.prof.pocPrice)} · Área Valor 70%: ${price(vpLab.prof.valPrice)} – ${price(vpLab.prof.vahPrice)} · Pasa el cursor sobre las barras para inspeccionar cada nodo.`
                  : `POC: ${price(vpLab.prof.pocPrice)} · 70% Value Area: ${price(vpLab.prof.valPrice)} – ${price(vpLab.prof.vahPrice)} · Hover bars to inspect each price bucket.`
              )}
            </div>
          </div>

          <aside className="arch-detail-card">
            <h3>{vpLab.title}</h3>
            <p>{vpLab.explain}</p>
            <p><strong>{es ? 'Cómo aplicarlo:' : 'How to apply it:'}</strong> {vpLab.usage}</p>
            <ul className="arch-bullets">
              <li>
                <b>POC (Point of Control):</b>{' '}
                {es
                  ? 'Nivel exacto donde se negoció el máximo volumen en USD. Funciona como imán de precio en consolidaciones y referencia de soporte/resistencia tras una ruptura.'
                  : 'Exact price bucket with highest dollar volume. Acts as a fair-value magnet during consolidation and a key retest level after breakouts.'}
              </li>
              <li>
                <b>HVN vs LVN:</b>{' '}
                {es
                  ? 'Las barras altas (HVN) representan zonas de alto consenso donde el precio tiende a frenarse (ideales para fijar S y R). Las barras bajas (LVN) son vacíos de liquidez que el precio cruza a gran velocidad.'
                  : 'Tall bars (HVN) show liquidity shelves that slow or reject price (ideal for S/R). Short bars (LVN) are low-liquidity pockets that price traverses rapidly.'}
              </li>
              <li>
                <b>{es ? 'Desglose Compra / Venta:' : 'Buy / Sell Split:'}</b>{' '}
                {es
                  ? 'La parte verde de cada barra mide volumen de velas alcistas y la roja el de velas bajistas, revelando si un nivel fue absorbido por compradores o por vendedores.'
                  : 'The green lower segment shows bullish-candle volume and red shows bearish-candle volume, revealing buyer vs seller absorption at each price level.'}
              </li>
            </ul>
          </aside>
        </div>
      </section>

      {/* Module 04: what the data is and when it is not current */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '04. Qué datos ves y cuándo no valen' : '04. What the data is and when not to trust it'}</h2>
          </div>
        </div>
        <ul className="arch-bullets">
          <li>{es ? 'Solo perpetuos USDT de OKX; opciones de BTC y ETH de Deribit. No hay datos de demostración.' : 'OKX USDT perpetuals only; BTC and ETH options from Deribit. There is no demo data.'}</li>
          <li>{es ? 'Solo velas de 5 minutos cerradas: la lectura va hasta el último cierre.' : 'Closed 5-minute candles only: readings run up to the last close.'}</li>
          <li>{es ? 'Una moneda sin datos nuevos durante 4 minutos, o con más de 2 velas de retraso, sale del tablero y se nombra en la barra de estado.' : 'A coin with no fresh data for 4 minutes, or more than 2 candles behind, leaves the board and is named in the status bar.'}</li>
          <li>{es ? 'Sin conexión, lo último que había se muestra en gris con su hora. No lo uses como dato actual.' : 'With no connection, the last data is shown greyed out with its time. Do not use it as current.'}</li>
          <li>{es ? 'El volumen agresor y el open interest necesitan cubrir la ventana; si no, se indica «sin dato».' : 'Taker volume and open interest must cover the window; otherwise it says there is no data.'}</li>
        </ul>
      </section>

      {/* Module 05: order flow and footprint */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '05. Order flow y footprint de una moneda' : '05. Order flow and footprint of a coin'}</h2>
          </div>
        </div>
        <ul className="arch-bullets">
          <li>{es ? 'Abre una moneda del tablero: debajo de las velas está el panel Order flow. Al abrirla, la app empieza a recuperar las últimas 4 horas de operaciones de OKX (puedes elegir de 1 a 12).' : 'Open a coin on the board: the Order flow panel sits under the candles. Opening it starts recovering the last 4 hours of OKX trades (1 to 12 selectable).'}</li>
          <li>{es ? 'Cada columna es una vela y cada fila un nivel de precio. En cada celda, las ventas agresoras van a la izquierda y las compras a la derecha, en moneda base. Negrita con marco = desequilibrio diagonal (por defecto 3:1). El marco oscuro es el POC de esa vela.' : 'Each column is a candle and each row a price level. In each cell, aggressor sells are on the left and buys on the right, in base currency. Bold with a frame = diagonal imbalance (3:1 by default). The dark frame is that candle’s POC.'}</li>
          <li>{es ? 'Debajo: delta de la vela, volumen y CVD (delta acumulado desde la primera operación que tiene la app, no desde el inicio del día). A la derecha del footprint: perfil de operaciones con POC, VAH y VAL (70 % del volumen). Más a la derecha: libro de órdenes.' : 'Below: candle delta, volume and CVD (cumulative delta from the first trade the app holds, not from the start of the day). Right of the footprint: trade profile with POC, VAH and VAL (70 % of volume). Further right: the order book.'}</li>
          <li>{es ? 'Rayado = faltan operaciones en esa vela (un corte de conexión o historia aún sin recuperar). No leas una vela rayada como completa. Si no llegan datos de OKX, el panel se apaga en gris y lo dice.' : 'Hatched = trades are missing in that candle (a connection cut or history not yet recovered). Do not read a hatched candle as complete. If OKX data stops, the panel greys out and says so.'}</li>
          <li>{es ? 'La app mantiene como máximo 3 monedas a la vez; si abres una cuarta se cierra la menos usada. Solo una pestaña recibe datos: la última que abras. Es contexto de lectura, no una señal de entrada.' : 'The app keeps at most 3 coins at once; opening a fourth closes the least used. Only one tab streams: the last one you open. It is reading context, not an entry signal.'}</li>
        </ul>
      </section>
    </div>
  );
}

