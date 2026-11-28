import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, Copy, Radio, Send } from 'lucide-react';
import type { Exchange } from '../data/crypto';
import { useI18n } from '../i18n/LocaleContext';
import { buildTradingOptions } from '../model/analysis';
import type { Flow, WindowId } from '../model/flow';
import { buildTitanPayload, publishToTitan, TITAN_CHANNEL, TITAN_MSG_TYPE } from '../model/titan';
import type { UniverseId } from '../model/universe';
import { buildVolumeProfile } from '../model/volumeProfile';
import { compactUsd, price, signedPct } from './format';
import { FONT, MONO } from './palette';
import { usePalette } from './usePalette';

interface Props {
  flow: Flow | null;
  exchange: Exchange | 'auto';
  windowId: WindowId;
  universe: UniverseId;
  onSelectWindow: (w: WindowId) => void;
  onSelectUniverse: (u: UniverseId) => void;
  onSelectExchange: (ex: Exchange | 'auto') => void;
  onInspectAsset: (symbol: string) => void;
  onOpenBoard: () => void;
  onToast: (msg: string) => void;
}

type WorkflowStepId = 'scope' | 'tunnels' | 'conviction' | 'execution';
type ManualPresetId = 'healthy-bull' | 'short-cover' | 'heavy-bear' | 'tight-range';
type VpShapeId = 'balanced-d' | 'support-b' | 'resistance-p' | 'live';
type TitanChannelId = 'rest' | 'postmessage' | 'broadcast';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function UserManual({
  flow,
  exchange,
  windowId,
  universe,
  onSelectWindow,
  onSelectUniverse,
  onSelectExchange,
  onInspectAsset,
  onOpenBoard,
  onToast,
}: Props) {
  const { lang } = useI18n();
  const es = lang === 'es';
  const pal = usePalette();

  // Module 1: 4-step workflow guide
  const [step, setStep] = useState<WorkflowStepId>('scope');

  // Module 2: Interactive chart, 15m arrow & Trend Strength Index lab
  const [preset, setPreset] = useState<ManualPresetId>('healthy-bull');
  const [simMovePct, setSimMovePct] = useState<number>(4.8);
  const [simOiPct, setSimOiPct] = useState<number>(6.2);
  const [sim15mPct, setSim15mPct] = useState<number>(0.85);
  const [simChecks, setSimChecks] = useState<number>(4);

  // Module 3: Interactive Volume Profile lab
  const [vpShape, setVpShape] = useState<VpShapeId>('support-b');
  const [vpLiveSymbol, setVpLiveSymbol] = useState<string>('');
  const [vpHoverIdx, setVpHoverIdx] = useState<number | null>(null);

  // Module 4: R:R & Trading Options simulator
  const [rrMode, setRrMode] = useState<'LONG' | 'SHORT' | 'WAIT'>('LONG');
  const [stopDistPct, setStopDistPct] = useState<number>(1.8);
  const [targetDistPct, setTargetDistPct] = useState<number>(4.2);

  // Module 5: Exchange & derivatives guide
  const [guideVenue, setGuideVenue] = useState<'binance' | 'bybit' | 'okx' | 'gate'>('okx');

  // Module 6: Titán integration hub
  const [titanChannel, setTitanChannel] = useState<TitanChannelId>('rest');
  const [titanSymbol, setTitanSymbol] = useState<string>('');
  const [dispatchCount, setDispatchCount] = useState<number>(0);
  const [lastDispatchInfo, setLastDispatchInfo] = useState<string | null>(null);

  const workflowSteps = useMemo(
    () =>
      es
        ? [
            {
              id: 'scope' as const,
              num: '01',
              title: 'Configura Ventana, Universo y Exchange',
              goal: 'Define el horizonte temporal y la profundidad del radar antes de leer señales.',
              how: 'La barra superior controla tres filtros fundamentales: la Ventana (24h para sesgo estructural diario, 4h para swing intradía, 1h para pulso rápido), el Universo (Top 20 para mayor liquidez y menor ruido; Top 40/80 para rotaciones de altcoins) y el Exchange en la barra de estado (Auto con conmutación automática o Binance / Bybit / OKX / Gate.io).',
              rules: [
                'Empieza siempre mirando 24h en Top 40 para entender si el día es comprador, vendedor o lateral.',
                'Baja a 4h o 1h únicamente cuando ya identificaste un sector líder y buscas el punto exacto de entrada.',
                'Si un exchange muestra distorsión puntual de funding, contrasta el mismo ticker cambiando de venue.',
              ],
              doTxt: 'Alinea 24h + 4h antes de ejecutar en 1h o 15m.',
              dontTxt: 'No operes picos aislados de 1h que contradicen la dirección dominante de 24h.',
              refLabel: 'Ventana / Universo / Exchange',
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
              title: 'Valida Build-Up, 5 Checks, Flecha 15m e Índice 1–100%',
              goal: 'Distingue entrada real de capital nuevo frente a simples cierres forzados o rebotes vacíos.',
              how: 'Cada tile concentra cuatro lecturas clave: el retorno %, el símbolo de Build-Up (punto relleno = sube el Open Interest con dinero nuevo; anillo hueco = cae el OI por cierre de posiciones), la flecha inferior derecha (↑/↓) con el impulso inmediato de los últimos 15 minutos, y al seleccionarlo obtienes los 5 Checks de convicción junto al Índice de Fuerza de Tendencia (1% al 100%).',
              rules: [
                'Check 1 (OI fresco): confirma apertura real de contratos a favor del precio.',
                'Check 2 (Ventana corta) + Flecha 15m: aseguran que la tendencia no está girando ahora mismo.',
                'Check 3 (Flujo Taker) + Checks 4 y 5 (BTC y Sector): validan agresión compradora/vendedora real y respaldo sistémico.',
              ],
              doTxt: 'Busca punto relleno + al menos 4/5 checks + flecha 15m apuntando al mismo lado + Índice ≥ 65%.',
              dontTxt: 'Desconfía de subidas con anillo hueco (short covering) cuya flecha 15m ya giró en rojo.',
              refLabel: 'Build-up · Índice 1–100%',
            },
            {
              id: 'execution' as const,
              num: '04',
              title: 'Ejecuta con Perfil de Volumen, S/R y Opciones de Trading',
              goal: 'Define entrada, invalidación y objetivo con gestión matemática del riesgo.',
              how: 'Abre el selector desplegable «Activos» (o haz clic sobre cualquier tarjeta/tile) para cargar el gráfico de velas de 5m con el Perfil de Volumen por niveles justo debajo. Ubica el POC (Point of Control), el Área de Valor 70%, la zona sombreada de entrada OI de 15m y los muros de Soporte/Resistencia. Luego revisa la sección «Opciones de Trading por activo» para escoger entre Continuación en Retroceso, Ruptura, Rechazo Táctico o Esperar.',
              rules: [
                'Usa el Perfil de Volumen debajo del gráfico para no comprar justo contra un Nodo de Alto Volumen superior (Resistencia).',
                'Coloca el Stop fuera de la Zona OI 15m o detrás del Soporte/Resistencia estructural.',
                'Si el activo está en Rango (barra central), espera ruptura con aumento de OI > +1% o opera solo extremos S/R.',
              ],
              doTxt: 'Exige un ratio R:R mínimo de 1 : 1.8 y espera confirmación de vela en el gatillo.',
              dontTxt: 'Nunca entres en medio de una zona vacía sin nivel de invalidación claro.',
              refLabel: 'Perfil · Opciones de Trading',
            },
          ]
        : [
            {
              id: 'scope' as const,
              num: '01',
              title: 'Set Window, Universe, and Exchange',
              goal: 'Lock in your time horizon and market breadth before evaluating individual setups.',
              how: 'The top controls define three core filters: Window (24h for structural daily bias, 4h for intraday swing, 1h for short-term momentum), Universe (Top 20 for deepest liquidity; Top 40/80 for altcoin rotation), and Exchange in the status bar (Auto failover or Binance / Bybit / OKX / Gate.io).',
              rules: [
                'Always inspect 24h + Top 40 first to know whether the session is risk-on, risk-off, or compressed.',
                'Drop down to 4h or 1h only after finding sector leadership to refine execution timing.',
                'Switch venues if funding or taker readings look skewed on a single exchange.',
              ],
              doTxt: 'Align 24h and 4h direction before timing entries on 1h or 15m.',
              dontTxt: 'Never chase isolated 1h spikes that fight a clear opposite 24h trend.',
              refLabel: 'Window / Universe / Venue',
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
              title: 'Verify Build-Up, 5 Checks, 15m Arrow & 1–100% Index',
              goal: 'Separate fresh capital inflows from short-lived position covering.',
              how: 'Each tile encodes four signals: window % change, Build-Up regime (filled dot = fresh contracts opening with OI +; hollow ring = contracts closing with OI −), the bottom-right ↑/↓ arrow for immediate 15-minute direction, and clicking/selecting reveals the 5 Conviction Checks plus the 1–100% Trend Strength Index.',
              rules: [
                'Check 1 (Fresh OI) validates that new leveraged money backs the move.',
                'Check 2 (Short confirm) + 15m Arrow verify momentum is active right now, not fading.',
                'Check 3 (Taker flow) + Checks 4 & 5 (BTC & Sector) confirm aggressive market orders and broad alignment.',
              ],
              doTxt: 'Look for a filled dot + 4/5+ checks + aligned 15m arrow + Trend Index ≥ 65%.',
              dontTxt: 'Be careful on hollow-ring rallies (short covering) whose 15m arrow just turned down.',
              refLabel: 'Build-up · 1–100% Index',
            },
            {
              id: 'execution' as const,
              num: '04',
              title: 'Execute with Volume Profile, S/R & Trading Options',
              goal: 'Anchor entries, invalidation, and targets to real price density levels.',
              how: 'Pick any asset from the topbar «Assets» dropdown or click its tile to open the 5m candle chart with the Volume Profile indicator directly below it. Locate the POC (Point of Control), 70% Value Area, shaded 15m OI zone, and Support/Resistance walls. Then inspect «Trading Options by Asset» to choose Continuation, Breakout, Tactical Fade, or Wait.',
              rules: [
                'Check the Volume Profile below the chart so you never buy directly into a heavy upper High-Volume Node.',
                'Place invalidation stops beyond the 15m OI Zone or structural Support/Resistance.',
                'In Rangebound regimes, wait for an OI breakout (> +1%) or trade outer range boundaries only.',
              ],
              doTxt: 'Require at least 1 : 1.8 R:R and wait for candle confirmation at the trigger.',
              dontTxt: 'Never enter mid-range without a nearby Volume Node or S/R stop anchor.',
              refLabel: 'Profile · Trading Options',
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

  // Simulated Trend Index & Candle series for Module 2
  const labEval = useMemo(() => {
    const isRange = Math.abs(simMovePct) < 0.7;
    const side: 'bull' | 'bear' | 'flat' = isRange ? 'flat' : simMovePct > 0 ? 'bull' : 'bear';
    const fresh = !isRange && simOiPct > 0.3;
    const aligned15m = isRange
      ? Math.abs(sim15mPct) < 0.45
      : simMovePct > 0
        ? sim15mPct > 0
        : sim15mPct < 0;

    let score = 0;
    let cMove = 0;
    let cOi = 0;
    let cChk = 0;
    let cShort = 0;
    if (isRange) {
      cMove = Math.round((1 - clamp(Math.abs(simMovePct) / 0.7, 0, 1)) * 100);
      cOi = Math.round((1 - clamp(Math.abs(simOiPct) / 6, 0, 1)) * 100);
      cChk = Math.round(clamp(1 - Math.abs(simMovePct) / 1.5, 0.3, 1) * 100);
      cShort = aligned15m ? 100 : 25;
      score = Math.round(clamp(0.45 * cMove + 0.15 * cOi + 0.25 * cChk + 0.15 * cShort, 1, 100));
    } else {
      cMove = Math.round(clamp(Math.abs(simMovePct) / 9, 0, 1) * 100);
      cOi = Math.round((fresh ? 0.45 + 0.55 * clamp(Math.abs(simOiPct) / 8, 0, 1) : 0.2 + 0.25 * clamp(Math.abs(simOiPct) / 8, 0, 1)) * 100);
      cChk = Math.round(clamp(simChecks / 5, 0, 1) * 100);
      cShort = aligned15m ? 100 : 10;
      score = Math.round(clamp(0.4 * cMove + 0.25 * cOi + 0.25 * cChk + 0.1 * cShort, 1, 100));
    }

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

    const scoreBand =
      score >= 70
        ? es
          ? '70–100% · Tendencia sólida: favorece operaciones a favor de la tendencia (Continuación / Ruptura).'
          : '70–100% · Strong trend: favors trend-following entries (Continuation / Breakout).'
        : score >= 40
          ? es
            ? '40–69% · Fuerza moderada: exige confirmación en la flecha de 15m y rebote exacto en Zona OI / S/R.'
            : '40–69% · Moderate strength: require 15m alignment and clean S/R or OI zone bounce.'
          : es
            ? '1–39% · Impulso débil o divergente: alto riesgo de lateralización o giro; prioriza Esperar.'
            : '1–39% · Weak or diverging move: high chop/reversal risk; prefer Wait.' ;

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

    return { isRange, side, fresh, aligned15m, score, cMove, cOi, cChk, cShort, scoreBand, buildLabel, regimeText, advice, bars };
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

  // Module 4: R:R Geometry & live sample
  const sampleAsset = useMemo(() => {
    if (!flow) return null;
    if (rrMode === 'LONG') return flow.featured.bullish[0] ?? flow.benchmark ?? flow.assets[0] ?? null;
    if (rrMode === 'SHORT') return flow.featured.bearish[0] ?? flow.benchmark ?? flow.assets[0] ?? null;
    return flow.rangebound[0] ?? flow.benchmark ?? flow.assets[0] ?? null;
  }, [flow, rrMode]);

  const sampleSetup = useMemo(() => {
    if (!flow || !sampleAsset) return null;
    return buildTradingOptions(sampleAsset, flow, lang)[0] ?? null;
  }, [flow, sampleAsset, lang]);

  const rrRatio = stopDistPct > 0 ? targetDistPct / stopDistPct : 0;
  const rrVerdict =
    rrMode === 'WAIT'
      ? es
        ? 'Modo Espera: no hay ventaja clara hasta romper el rango con expansión de OI > +1%.'
        : 'Wait mode: no clean edge until price breaks outside the box with > +1% OI expansion.'
      : rrRatio >= 2
        ? es
          ? `Ratio saludable (1 : ${rrRatio.toFixed(1)}). La recompensa duplica con creces el riesgo asumido, permitiendo ser rentable incluso acertando menos del 50% de las veces.`
          : `Healthy ratio (1 : ${rrRatio.toFixed(1)}). Reward clearly outweighs risk, supporting positive expectancy even below a 50% win rate.`
        : rrRatio >= 1.4
          ? es
            ? `Ratio aceptable (1 : ${rrRatio.toFixed(1)}). Exige confirmación fuerte en 15m, al menos 4/5 checks y soporte/resistencia cercano en el Perfil de Volumen.`
            : `Acceptable ratio (1 : ${rrRatio.toFixed(1)}). Require 15m confirmation, 4/5+ checks, and clean Volume Profile S/R alignment.`
          : es
            ? `Ratio desfavorable (1 : ${rrRatio.toFixed(1)}). El precio está demasiado cerca del muro objetivo; espera un retroceso hacia la Zona OI o el POC.`
            : `Poor ratio (1 : ${rrRatio.toFixed(1)}). Entry is too close to the target wall; wait for a pullback to the OI zone or POC.`;

  // Module 6: Live Titán JSON Payload
  const titanPayload = useMemo(() => {
    if (!flow) return null;
    return buildTitanPayload(flow, {
      exchangeMode: exchange,
      universe: universe.toUpperCase(),
      lang,
      symbol: titanSymbol || undefined,
    });
  }, [flow, exchange, universe, lang, titanSymbol]);

  const previewJson = useMemo(() => {
    if (!titanPayload) return '';
    const trimmed = {
      ...titanPayload,
      assets: titanPayload.assets.slice(0, 2),
      _note: titanPayload.assets.length > 2 ? `... +${titanPayload.assets.length - 2} assets omitted in preview` : undefined,
    };
    return JSON.stringify(trimmed, null, 2);
  }, [titanPayload]);

  const apiEndpointUrl = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://tu-servidor';
    const qs = new URLSearchParams({ window: windowId, universe, exchange, lang });
    if (titanSymbol) qs.set('symbol', titanSymbol);
    return `${base}/api/titan/feed?${qs.toString()}`;
  }, [windowId, universe, exchange, lang, titanSymbol]);

  const handleDispatchTitan = () => {
    if (!titanPayload) return;
    const { channels } = publishToTitan(titanPayload);
    setDispatchCount(c => c + 1);
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLastDispatchInfo(`${ts} · ${titanPayload.assets.length} ${es ? 'activos enviados vía' : 'assets pushed via'} ${channels.join(' + ')}`);
    onToast(es ? `Paquete emitido al canal de Titán (${titanPayload.assets.length} activos).` : `Signal payload dispatched to Titán (${titanPayload.assets.length} assets).`);
  };

  const handleCopy = async (text: string, okMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(okMsg);
    } catch {
      onToast(es ? 'El navegador bloqueó el portapapeles.' : 'Clipboard access blocked by browser.');
    }
  };

  const venueDetails = useMemo(
    () => ({
      binance: {
        name: 'Binance Futures',
        strength: es ? 'Máxima profundidad en libro y volumen global' : 'Deepest global order book & perp volume',
        bestFor: es ? 'Referencia principal de mercado y rupturas limpias en Top 80.' : 'Primary market benchmark and clean Top 80 breakouts.',
        coverage: 96,
        oiDepth: 95,
        speed: 92,
      },
      bybit: {
        name: 'Bybit Linear',
        strength: es ? 'Muy sensible a flujos minoristas y rotaciones en altcoins' : 'Highly responsive to altcoin rotation & perpetual flows',
        bestFor: es ? 'Detectar momentum temprano en Memes, AI y Capa 1.' : 'Spotting early momentum in Memes, AI, and Layer 1s.',
        coverage: 90,
        oiDepth: 88,
        speed: 90,
      },
      okx: {
        name: 'OKX Perpetuals (v5)',
        strength: es ? 'Equilibrio institucional Asia/Europa y métricas taker/OI limpias' : 'Balanced institutional flow with clean v5 taker/OI data',
        bestFor: es ? 'Validar divergencias de Open Interest y flujos en Majors/DeFi.' : 'Validating OI divergences and Majors/DeFi positioning.',
        coverage: 92,
        oiDepth: 91,
        speed: 89,
      },
      gate: {
        name: 'Gate.io USDT',
        strength: es ? 'Cobertura extensa de long-tail y respaldo automático final' : 'Wide long-tail coverage and reliable final failover',
        bestFor: es ? 'Respaldo continuo cuando otros venues limitan peticiones.' : 'Continuous availability when primary venues rate-limit.',
        coverage: 84,
        oiDepth: 78,
        speed: 85,
      },
    }),
    [es],
  );

  const activeVenue = venueDetails[guideVenue];

  return (
    <div className="manual">
      {/* Hero Banner */}
      <section className="manual-hero">
        <div className="manual-hero-copy">
          <p className="arch-kicker">
            {es ? 'Manual de Usuario · Guía Completa y Conexión Titán' : 'User Manual · Complete Guide & Titán Integration'}
          </p>
          <h1>
            {es
              ? 'Guía detallada para interpretar el flujo de órdenes, el perfil de volumen y conectar datos con Titán'
              : 'Comprehensive guide to interpreting order flow, volume profile density, and streaming to Titán'}
          </h1>
          <p className="arch-lead">
            {es
              ? 'Domina cada sección mediante simuladores dinámicos: desde el flujo en 4 fases, la lectura del Índice de Fuerza de Tendencia (1–100%) y el nuevo Perfil de Volumen por niveles de precio, hasta el protocolo técnico para suministrar los datos recolectados a la mega app Titán.'
              : 'Master every view with dynamic simulators: from the 4-phase workflow, 1–100% Trend Strength Index, and price-level Volume Profile indicator to the Trading Options matrix and live data bridge feeding the Titán mega app.'}
          </p>
        </div>
        <div className="manual-hero-side">
          <div className="manual-stat-row">
            <div>
              <span>{es ? 'Módulos interactivos' : 'Interactive modules'}</span>
              <b className="mono">06</b>
            </div>
            <div>
              <span>{es ? 'Exchanges integrados' : 'Supported venues'}</span>
              <b className="mono">4 + Deribit</b>
            </div>
            <div>
              <span>{es ? 'Mega app destino' : 'Ecosystem sink'}</span>
              <b>Titán App</b>
            </div>
          </div>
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
                {`Window: ${windowId}  ·  Universe: ${universe.toUpperCase()}  ·  Exchange: ${exchange.toUpperCase()}  ·  BTC: ${flow?.benchmark ? signedPct(flow.benchmark.changePct) : '—'}`}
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

      {/* Module 02: Interactive Chart, 15m Arrow & Trend Strength Index Simulator */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '02. Anatomía del gráfico, flecha 15m e Índice de Tendencia (1–100%)' : '02. Chart Anatomy, 15m Arrow & Trend Index (1–100%)'}</h2>
            <p>
              {es
                ? 'Explora cómo se combinan las velas de 5m, la zona de entrada OI 15m, la flecha direccional de 15m y los 4 componentes ponderados del Índice de Fuerza.'
                : 'Explore how 5m candles, the 15m OI entry zone, the 15m directional arrow, and the 4 weighted Trend Index components work together.'}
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

              <div className="trend-index manual-lab-index">
                <div className="trend-index-head">
                  <div>
                    <span className="trend-index-kicker">{es ? 'Índice de Fuerza (1–100%)' : 'Trend Strength Index (1–100%)'}</span>
                    <strong className={`trend-index-regime ${labEval.side}`}>{labEval.regimeText}</strong>
                  </div>
                  <span className={`trend-index-score mono ${labEval.side}`}>{labEval.score}%</span>
                </div>
                <div className="trend-index-bar">
                  <span className={labEval.side} style={{ width: `${labEval.score}%` }} />
                </div>
                <div className="trend-index-comps">
                  <span>{labEval.isRange ? (es ? 'Compresión' : 'Tight') : (es ? 'Impulso' : 'Move')} <b className="mono">{labEval.cMove}%</b></span>
                  <span>OI <b className="mono">{labEval.cOi}%</b></span>
                  <span>Checks <b className="mono">{labEval.cChk}%</b></span>
                  <span>15m <b className="mono">{labEval.cShort}%</b></span>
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
                <span className="mono">{labEval.score}%</span>
              </div>
              <p>{labEval.advice}</p>
            </div>

            <div className="manual-explain-list">
              <strong>{es ? 'Cómo leer los umbrales del Índice (1–100%):' : 'Interpreting Index Thresholds (1–100%):'}</strong>
              <p>{labEval.scoreBand}</p>
              <p className="muted">
                {es
                  ? 'Ponderación en tendencia: 40% magnitud y rango relativo + 25% convicción de OI nuevo + 25% proporción de checks + 10% alineación de 15m. En activos laterales mide el grado de compresión del rango.'
                  : 'Trending weights: 40% relative move + 25% fresh OI conviction + 25% checks score + 10% 15m alignment. For rangebound coins it measures price/OI compression tightness.'}
              </p>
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

      {/* Module 04: Trading Options & R:R Interactive Ladder */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '04. Cómo operar con «Opciones de Trading por activo» y Riesgo/Beneficio' : '04. Using «Trading Options by Asset» & Risk/Reward'}</h2>
            <p>
              {es
                ? 'Ajusta Stop y Objetivo para entender cómo se calcula el ratio R:R y cuándo elegir Continuación, Ruptura, Rechazo Táctico o Esperar.'
                : 'Adjust Stop and Target distances to see how the R:R ladder works and when to choose Continuation, Breakout, Tactical Fade, or Wait.'}
            </p>
          </div>
          <div className="arch-controls-row">
            {(['LONG', 'SHORT', 'WAIT'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                className={`arch-tab${rrMode === mode ? ' on' : ''}`}
                onClick={() => setRrMode(mode)}
              >
                {mode === 'WAIT' ? (es ? 'ESPERAR (Rango)' : 'WAIT (Range)') : mode}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <svg viewBox="0 0 600 220" className="arch-svg" role="img" aria-label={es ? 'Escalera visual de Riesgo vs Beneficio' : 'Visual Risk to Reward price ladder'}>
              {(() => {
                const base = 100;
                const entryY = 122;
                const pxPerPct = 13;
                const rewardH = clamp(targetDistPct * pxPerPct, 18, 86);
                const riskH = clamp(stopDistPct * pxPerPct, 16, 72);
                const targetY = rrMode === 'SHORT' ? entryY + rewardH : entryY - rewardH;
                const stopY = rrMode === 'SHORT' ? entryY - riskH : entryY + riskH;
                const rewardTop = Math.min(entryY, targetY);
                const riskTop = Math.min(entryY, stopY);

                return (
                  <>
                    <rect x="64" y={rewardTop} width="260" height={Math.abs(targetY - entryY)} fill={pal.bullSoft} stroke={pal.bull} strokeOpacity="0.45" rx="4" />
                    <text x="194" y={rewardTop + Math.abs(targetY - entryY) / 2 + 4} textAnchor="middle" fill={pal.bullInk} fontSize="11.5" fontWeight="700" fontFamily={MONO}>
                      {es ? `OBJETIVO (+${targetDistPct.toFixed(1)}%)` : `TARGET (+${targetDistPct.toFixed(1)}%)`}
                    </text>

                    <rect x="64" y={riskTop} width="260" height={Math.abs(stopY - entryY)} fill={pal.bearSoft} stroke={pal.bear} strokeOpacity="0.45" rx="4" />
                    <text x="194" y={riskTop + Math.abs(stopY - entryY) / 2 + 4} textAnchor="middle" fill={pal.bearInk} fontSize="11.5" fontWeight="700" fontFamily={MONO}>
                      {es ? `RIESGO STOP (-${stopDistPct.toFixed(1)}%)` : `STOP RISK (-${stopDistPct.toFixed(1)}%)`}
                    </text>

                    <line x1="48" y1={entryY} x2="344" y2={entryY} stroke={pal.ink} strokeWidth="2.2" />
                    <text x="354" y={entryY + 4} fill={pal.ink} fontSize="12" fontWeight="700" fontFamily={MONO}>
                      {es ? `ENTRADA · ${base.toFixed(1)}` : `ENTRY · ${base.toFixed(1)}`}
                    </text>

                    <rect x="372" y="34" width="208" height="72" rx="10" fill={pal.panel} stroke={pal.line} />
                    <text x="388" y="57" fill={pal.muted} fontSize="10.5" fontWeight="700" fontFamily={FONT}>
                      {es ? 'RATIO RIESGO : BENEFICIO' : 'RISK : REWARD RATIO'}
                    </text>
                    <text x="388" y="88" fill={rrRatio >= 1.8 ? pal.bullInk : pal.bearInk} fontSize="24" fontWeight="800" fontFamily={MONO}>
                      {`1 : ${rrRatio.toFixed(1)}`}
                    </text>

                    <rect x="372" y="122" width="208" height="68" rx="10" fill={pal.panel} stroke={pal.line} />
                    <text x="388" y="144" fill={pal.muted} fontSize="10.5" fontWeight="700" fontFamily={FONT}>
                      {es ? 'EJEMPLO EN VIVO DEL TABLERO' : 'LIVE BOARD EXAMPLE'}
                    </text>
                    <text x="388" y="165" fill={pal.ink} fontSize="12.5" fontWeight="700" fontFamily={MONO}>
                      {sampleAsset ? `${sampleAsset.symbol} · ${price(sampleAsset.price)}` : 'BTC · —'}
                    </text>
                    <text x="388" y="180" fill={pal.ink2} fontSize="10.5" fontFamily={MONO}>
                      {sampleSetup ? `R:R ${sampleSetup.rr} · Fit ${sampleSetup.fitPct}%` : '—'}
                    </text>
                  </>
                );
              })()}
            </svg>
          </div>

          <div className="arch-detail-card">
            <div className="arch-sliders">
              <label className="arch-slider">
                <span>
                  {es ? 'Distancia al Stop Loss (%)' : 'Stop Loss Distance (%)'}
                  <b className="mono bear">{stopDistPct.toFixed(1)}%</b>
                </span>
                <input type="range" min={0.5} max={5} step={0.1} value={stopDistPct} onChange={e => setStopDistPct(Number(e.target.value))} />
              </label>
              <label className="arch-slider">
                <span>
                  {es ? 'Distancia al Objetivo S/R (%)' : 'Target Distance (%)'}
                  <b className="mono bull">{targetDistPct.toFixed(1)}%</b>
                </span>
                <input type="range" min={1} max={10} step={0.1} value={targetDistPct} onChange={e => setTargetDistPct(Number(e.target.value))} />
              </label>
            </div>

            <div className={`arch-verdict ${rrMode === 'WAIT' ? 'flat' : rrRatio >= 1.8 ? 'bull' : 'bear'}`}>
              <div className="arch-verdict-head">
                <strong>{rrMode === 'LONG' ? 'Setup LONG' : rrMode === 'SHORT' ? 'Setup SHORT' : es ? 'Escenario ESPERAR' : 'WAIT Scenario'}</strong>
                <span className="mono">R:R 1 : {rrRatio.toFixed(1)}</span>
              </div>
              <p>{rrVerdict}</p>
            </div>

            <ul className="arch-bullets">
              <li>
                <b>{es ? 'Continuación en Retroceso:' : 'Pullback Continuation:'}</b>{' '}
                {es
                  ? 'Escenario principal cuando hay acumulación fresca; busca entrada en la Zona OI de 15m con stop protegido tras el soporte.'
                  : 'Primary trend setup on fresh build-up; enters near the 15m OI Zone with stop anchored behind structural support.'}
              </li>
              <li>
                <b>{es ? 'Ruptura con Flujo:' : 'Momentum Breakout:'}</b>{' '}
                {es
                  ? 'Solo válida tras cierre de vela de 5m/15m fuera del muro S/R acompañado de flecha 15m en la misma dirección.'
                  : 'Valid only on confirmed 5m/15m closes beyond S/R paired with aligned 15m arrow momentum.'}
              </li>
            </ul>

            {sampleAsset && (
              <div className="arch-picked-note">
                <span>{es ? 'Inspeccionar ejemplo real:' : 'Inspect live example:'}</span>
                <button
                  type="button"
                  className="arch-inline-link"
                  onClick={() => {
                    onInspectAsset(sampleAsset.symbol);
                    onOpenBoard();
                  }}
                >
                  {sampleAsset.symbol} ({signedPct(sampleAsset.changePct)}) →
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Module 05: Multi-Exchange Guide, Funding & Taker Flow */}
      <section className="arch-section">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '05. Exchanges, Funding Rate, Compras Taker y Niveles S/R' : '05. Venues, Funding Rate, Taker Flow & S/R Levels'}</h2>
            <p>
              {es
                ? 'Aprende cuándo fijar manualmente Binance, Bybit, OKX o Gate.io, y cómo leer el Funding Rate junto al porcentaje de agresores Taker.'
                : 'Learn when to lock Binance, Bybit, OKX, or Gate.io manually, and how Funding Rate and Taker Buy Share refine entry timing.'}
            </p>
          </div>
          <div className="arch-controls-row">
            {(['binance', 'bybit', 'okx', 'gate'] as const).map(v => (
              <button
                key={v}
                type="button"
                className={`arch-tab${guideVenue === v ? ' on' : ''}`}
                onClick={() => setGuideVenue(v)}
              >
                {v === 'gate' ? 'Gate.io' : v.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="manual-venue-grid">
          <div className="arch-diagram-box">
            <div className="manual-bars">
              {[
                { label: es ? 'Cobertura Top 80' : 'Top 80 Coverage', val: activeVenue.coverage },
                { label: es ? 'Profundidad OI / Taker' : 'OI / Taker Depth', val: activeVenue.oiDepth },
                { label: es ? 'Velocidad de refresco' : 'Refresh Speed', val: activeVenue.speed },
              ].map(m => (
                <div key={m.label} className="manual-bar-row">
                  <div className="manual-bar-lbl">
                    <span>{m.label}</span>
                    <b className="mono">{m.val}%</b>
                  </div>
                  <div className="trend-index-bar">
                    <span className="bull" style={{ width: `${m.val}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="manual-quick-actions">
              <span>{es ? 'Activar este exchange ahora:' : 'Switch live feed to this venue:'}</span>
              <button
                type="button"
                className={`arch-tab${exchange === guideVenue ? ' on' : ''}`}
                onClick={() => onSelectExchange(guideVenue)}
              >
                {exchange === guideVenue
                  ? es ? `✓ ${activeVenue.name} activo` : `✓ ${activeVenue.name} active`
                  : es ? `Usar ${activeVenue.name}` : `Switch to ${activeVenue.name}`}
              </button>
              <button
                type="button"
                className={`arch-tab${exchange === 'auto' ? ' on' : ''}`}
                onClick={() => onSelectExchange('auto')}
              >
                Auto
              </button>
            </div>
          </div>

          <aside className="arch-detail-card">
            <h3>{activeVenue.name}</h3>
            <p><strong>{activeVenue.strength}</strong></p>
            <p>{activeVenue.bestFor}</p>
            <ul className="arch-bullets">
              <li>
                <b>Funding Rate:</b>{' '}
                {es
                  ? 'Valores > +0.03% indican exceso de largos apalancados (riesgo de barrido bajista); valores negativos (< -0.02%) favorecen squeezes alcistas si entra volumen comprador.'
                  : 'Readings > +0.03% warn of crowded longs; negative funding (< -0.02%) adds short-squeeze fuel when spot/taker demand flips positive.'}
              </li>
              <li>
                <b>{es ? 'Compras Taker:' : 'Taker Buys:'}</b>{' '}
                {es
                  ? 'Por encima del 52% demuestra compradores cruzando el spread a mercado; por debajo del 48% indica presión vendedora dominante.'
                  : 'Above 52% shows aggressive market buyers lifting asks; below 48% signals dominant sell-side market aggression.'}
              </li>
            </ul>
            <div className="arch-code-ref">
              <span>{es ? 'Niveles S/R' : 'S/R source'}</span>
              <code>{es ? 'BTC/ETH: Deribit · Alts: Vol 48h' : 'BTC/ETH: Deribit · Alts: 48h Vol'}</code>
            </div>
          </aside>
        </div>
      </section>

      {/* Module 06: Titán Mega App Integration Hub */}
      <section className="arch-section manual-titan-sec">
        <div className="arch-sec-head">
          <div>
            <h2>{es ? '06. Conexión y Suministro de Datos hacia la Mega App Titán' : '06. Live Data Supply to Titán Mega App'}</h2>
            <p>
              {es
                ? 'Esta aplicación funciona como nodo recolector especializado dentro del ecosistema Titán, entregando automáticamente en tiempo real las lecturas de Order Flow, Perfil de Volumen, Índice 1–100% y Opciones de Trading.'
                : 'This module runs as a dedicated Order Flow collector inside the Titán ecosystem, streaming live readings, 1–100% Trend Strength, and Trading Options across three synced integration channels.'}
            </p>
          </div>
          <div className="arch-controls-row">
            {([
              { id: 'rest', label: 'REST JSON (/api/titan/feed)' },
              { id: 'postmessage', label: 'Iframe postMessage' },
              { id: 'broadcast', label: 'BroadcastChannel' },
            ] as const).map(c => (
              <button
                key={c.id}
                type="button"
                className={`arch-tab${titanChannel === c.id ? ' on' : ''}`}
                onClick={() => setTitanChannel(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-split">
          <div className="arch-diagram-box">
            <svg viewBox="0 0 700 220" className="arch-svg" role="img" aria-label={es ? 'Flujo de datos hacia Titán' : 'Data pipeline into Titán'}>
              <defs>
                <marker id="titan-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={pal.bullLine} />
                </marker>
              </defs>

              <rect x="16" y="48" width="176" height="124" rx="12" fill={pal.panel} stroke={pal.line} />
              <text x="30" y="74" fill={pal.muted} fontSize="10" fontWeight="700" fontFamily={MONO}>EXCHANGES + DERIBIT</text>
              <text x="30" y="96" fill={pal.ink} fontSize="13.5" fontWeight="700" fontFamily={FONT}>Crypto Order Flow</text>
              <text x="30" y="118" fill={pal.ink2} fontSize="11" fontFamily={MONO}>5m Velas · OI · Taker</text>
              <text x="30" y="136" fill={pal.ink2} fontSize="11" fontFamily={MONO}>Índice 1–100% · R:R</text>
              <text x="30" y="156" fill={pal.bullInk} fontSize="10.5" fontWeight="700" fontFamily={MONO}>
                {flow ? `${flow.assets.length} ${es ? 'activos listos' : 'assets ready'}` : 'Loading...'}
              </text>

              {[
                { id: 'rest' as const, y: 26, title: 'GET /api/titan/feed', sub: 'Pull JSON + ETag 304' },
                { id: 'postmessage' as const, y: 88, title: 'window.postMessage', sub: TITAN_MSG_TYPE },
                { id: 'broadcast' as const, y: 150, title: 'BroadcastChannel', sub: TITAN_CHANNEL },
              ].map(ch => {
                const active = titanChannel === ch.id;
                const cy = ch.y + 22;
                return (
                  <g key={ch.id} onClick={() => setTitanChannel(ch.id)} style={{ cursor: 'pointer' }}>
                    <path d={`M 192 110 C 228 110, 228 ${cy}, 264 ${cy}`} fill="none" stroke={active ? pal.bullLine : pal.line} strokeWidth={active ? 2.2 : 1.3} />
                    <path d={`M 454 ${cy} C 482 ${cy}, 484 110, 514 110`} fill="none" stroke={active ? pal.bullLine : pal.line} strokeWidth={active ? 2.2 : 1.3} markerEnd={active ? 'url(#titan-arrow)' : undefined} />
                    {active && (
                      <circle r="3.8" fill={pal.bullLine}>
                        <animateMotion dur="1.5s" repeatCount="indefinite" path={`M 192 110 C 228 110, 228 ${cy}, 264 ${cy} L 454 ${cy} C 482 ${cy}, 484 110, 514 110`} />
                      </circle>
                    )}
                    <rect x="266" y={ch.y} width="188" height="44" rx="9" fill={active ? pal.bullSoft : pal.panel} stroke={active ? pal.bull : pal.line} strokeWidth={active ? 1.8 : 1} />
                    <text x="278" y={ch.y + 19} fill={active ? pal.bullInk : pal.ink} fontSize="11.5" fontWeight="700" fontFamily={MONO}>{ch.title}</text>
                    <text x="278" y={ch.y + 34} fill={pal.muted} fontSize="10" fontFamily={MONO}>{ch.sub}</text>
                  </g>
                );
              })}

              <rect x="518" y="42" width="166" height="136" rx="12" fill={pal.panel} stroke={pal.ink} strokeWidth="1.8" />
              <text x="532" y="68" fill={pal.bullInk} fontSize="10.5" fontWeight="700" fontFamily={MONO}>MEGA APP DESTINO</text>
              <text x="532" y="92" fill={pal.ink} fontSize="18" fontWeight="800" fontFamily={FONT}>Titán</text>
              <text x="532" y="116" fill={pal.ink2} fontSize="11" fontFamily={FONT}>
                {es ? 'Consume en tiempo real:' : 'Consumes in real time:'}
              </text>
              <text x="532" y="136" fill={pal.muted} fontSize="10" fontFamily={MONO}>• marketPulse &amp; regime</text>
              <text x="532" y="152" fill={pal.muted} fontSize="10" fontFamily={MONO}>• trendIndex (1–100%)</text>
              <text x="532" y="168" fill={pal.muted} fontSize="10" fontFamily={MONO}>• tradingOptions[]</text>
            </svg>

            <div className="manual-titan-controls">
              <label className="trading-picker">
                <span>{es ? 'Filtrar payload' : 'Filter payload'}</span>
                <select
                  className="trading-select"
                  value={titanSymbol}
                  onChange={e => setTitanSymbol(e.target.value)}
                >
                  <option value="">{es ? `Todos (${flow?.assets.length ?? 0} activos)` : `All (${flow?.assets.length ?? 0} assets)`}</option>
                  {flow?.assets.map(a => (
                    <option key={a.symbol} value={a.symbol}>
                      {a.symbol} · {a.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="manual-titan-btns">
                <button type="button" className="arch-cta" disabled={!titanPayload} onClick={handleDispatchTitan}>
                  <Send size={14} aria-hidden="true" />
                  {es ? `Emitir a Titán (${dispatchCount})` : `Push to Titán (${dispatchCount})`}
                </button>
                <button
                  type="button"
                  className="btn manual-copy-btn"
                  onClick={() =>
                    handleCopy(
                      apiEndpointUrl,
                      es ? 'URL del feed para Titán copiada.' : 'Titán feed URL copied.',
                    )
                  }
                >
                  <Copy size={13} aria-hidden="true" />
                  {es ? 'Copiar URL API' : 'Copy API URL'}
                </button>
                <button
                  type="button"
                  className="btn manual-copy-btn"
                  disabled={!titanPayload}
                  onClick={() =>
                    titanPayload &&
                    handleCopy(
                      JSON.stringify(titanPayload, null, 2),
                      es ? 'JSON completo de Titán copiado.' : 'Full Titán JSON copied.',
                    )
                  }
                >
                  <Copy size={13} aria-hidden="true" />
                  {es ? 'Copiar JSON vivo' : 'Copy Live JSON'}
                </button>
              </div>
            </div>

            {lastDispatchInfo && (
              <div className="manual-dispatch-log mono">
                <Radio size={13} aria-hidden="true" />
                <span>{lastDispatchInfo}</span>
              </div>
            )}
          </div>

          <aside className="arch-detail-card">
            <div className="arch-detail-meta">
              <span>{es ? 'Contrato Titán' : 'Titán Contract'}</span>
              <span aria-hidden="true">·</span>
              <span>titan.crypto.orderflow.v1</span>
            </div>
            <h3>
              {titanChannel === 'rest'
                ? es ? 'Sincronización HTTP REST' : 'HTTP REST Polling'
                : titanChannel === 'postmessage'
                  ? es ? 'Embebido en Titán (Iframe)' : 'Embedded inside Titán (Iframe)'
                  : es ? 'Canal multi-pestaña en navegador' : 'Cross-Tab BroadcastChannel'}
            </h3>
            <p>
              {titanChannel === 'rest'
                ? es
                  ? 'Titán puede consultar /api/titan/feed cada 30–60s enviando la cabecera If-None-Match para recibir 304 Not Modified cuando no haya velas nuevas.'
                  : 'Titán can poll /api/titan/feed every 30–60s with If-None-Match to get lightweight 304 responses between candle refreshes.'
                : titanChannel === 'postmessage'
                  ? es
                    ? 'Cuando esta app se carga dentro de Titán, emite automáticamente eventos TITAN_ORDERFLOW_FEED a window.parent y responde al instante cuando Titán envía TITAN_REQUEST_SYNC.'
                    : 'When mounted inside Titán, this module emits TITAN_ORDERFLOW_FEED messages to window.parent and replies immediately to TITAN_REQUEST_SYNC.'
                  : es
                    ? 'Si Titán corre en otra pestaña del mismo origen, suscribirse a BroadcastChannel("titan:orderflow") entrega actualizaciones automáticas en cada refresco del mercado.'
                    : 'If Titán runs in another tab on the same origin, subscribing to BroadcastChannel("titan:orderflow") delivers instant push updates.'}
            </p>
            <ul className="arch-bullets">
              <li><b>marketPulse:</b> {es ? 'Conteo total de alcistas, bajistas, rango, retorno de BTC y sector líder/rezagado.' : 'Breadth counts, BTC benchmark % change, and top/bottom sectors.'}</li>
              <li><b>trendIndex + buildUp:</b> {es ? 'Índice 1–100%, desglose de impulso/OI/checks/15m y régimen de contratos nuevos.' : '1–100% score, component weights, and fresh OI build-up classification.'}</li>
              <li><b>levels + tradingOptions[]:</b> {es ? 'Soportes, resistencias, zona OI 15m y 3 escenarios listos (entrada, stop, objetivo y R:R).' : 'S/R levels, 15m OI zone, and 3 actionable setups with entry/stop/target/R:R.'}</li>
            </ul>
            <div className="manual-json-box">
              <div className="manual-json-head">
                <span>{es ? 'Vista previa del paquete vivo' : 'Live payload preview'}</span>
                <code>{apiEndpointUrl.replace(/^https?:\/\/[^/]+/, '')}</code>
              </div>
              <pre className="manual-json-pre">{previewJson || (es ? 'Esperando snapshot del mercado...' : 'Waiting for live market snapshot...')}</pre>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
