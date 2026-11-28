import type { BuildUpCode, WindowId } from '../model/flow';
import type { UniverseId } from '../model/universe';

export interface GuideItem {
  title: string;
  body: string;
}

export interface Messages {
  language: string;
  navBoard: string;
  navArch: string;
  navManual: string;
  docTitle: string;
  marketLong: string;
  windows: Record<WindowId, { label: string; scope: string }>;
  universes: Record<UniverseId, { label: string; hint: string }>;
  sectors: Record<string, string>;
  buildUp: { short: Record<BuildUpCode, string>; full: Record<BuildUpCode, string> };
  copyAi: string;
  copyAiTitle: string;
  saveImage: string;
  saving: string;
  toggleTheme: string;
  searchPlaceholder: string;
  searchAria: string;
  selectAsset: string;
  selectAssetAria: string;
  filterAssets: string;
  clearSelection: string;
  noMatches: string;
  openFullDetail: string;
  selectedAssetLabel: string;
  candlesLabel: string;
  toastImageFail: string;
  toastCopied: string;
  toastClipboard: string;
  hint: string;
  demoTitle: string;
  demoNoServerLead: string;
  demoNoServerMid: string;
  demoNoServerTail: string;
  demoNoServerEnd: string;
  demoAskedLead: string;
  demoAskedMid: string;
  demoAskedEnd: string;
  demoFailLead: string;
  demoFailMid: string;
  demoFailEnd: string;
  demoRunLead: string;
  demoRunMid: string;
  demoRunEnd: string;
  updatedNow: string;
  updatedMin: string;
  live: string;
  exchangeLabel: string;
  exchangeAuto: string;
  cryptoLine: string;
  loadingCrypto: string;
  loadingConnect: string;
  up: string;
  flat: string;
  down: string;
  ofCount: string;
  asOf: string;
  windowLine: string;
  leading: string;
  lagging: string;
  spread: string;
  beyond: string;
  sectorTip: string;
  now: string;
  bullishCount: string;
  bearishCount: string;
  rangeboundCount: string;
  moreCount: string;
  noneMoved: string;
  moreBullish: string;
  moreBearish: string;
  benchmarkTitle: string;
  convictionTip: string;
  trend15m: string;
  sideBullish: string;
  sideBearish: string;
  sideRange: string;
  rankSideBull: string;
  rankSideBear: string;
  support: string;
  zone: string;
  resistance: string;
  puts: string;
  calls: string;
  noProfile: string;
  close: string;
  detailAria: string;
  ledeFlat: string;
  ledeRank: string;
  whyRank: string;
  readings: string;
  statBuildUp: string;
  statOi: string;
  statFunding: string;
  statTaker: string;
  takerShare: string;
  statSupport: string;
  statResistance: string;
  statZone: string;
  statSector: string;
  legendSupportOptions: string;
  legendSupportVolume: string;
  legendResistanceOptions: string;
  legendResistanceVolume: string;
  legendSupport: string;
  legendResistance: string;
  legendZoneCrypto: string;
  notAdvice: string;
  checksWord: string;
  levelLine: string;
  guideTitle: string;
  guideSubtitle: string;
  guideItems: GuideItem[];
  trendIndexTitle: string;
  trendRegimeBull: string;
  trendRegimeBear: string;
  trendRegimeRange: string;
  trendCompMove: string;
  trendCompRange: string;
  trendCompOi: string;
  trendCompChecks: string;
  trendCompShort: string;
  tradingSectionTitle: string;
  tradingSectionSubtitle: string;
  tradingAssetPicker: string;
  tradingEntry: string;
  tradingStop: string;
  tradingTarget: string;
  tradingRr: string;
  tradingFit: string;
  tradingTrigger: string;
  tradingDisclaimer: string;
  actionWait: string;
  vpTitle: string;
  vpSubtitle: string;
  vpPoc: string;
  vpVa: string;
  vpBuy: string;
  vpSell: string;
  vpSpot: string;
  vpHoverHint: string;
  vpDensity: string;
  vpRolePoc: string;
  vpRoleSup: string;
  vpRoleRes: string;
  vpRoleHvn: string;
  vpRoleVa: string;
  vpRoleLvn: string;
  footerHowTitle: string;
  footerHow: string;
  footerHowCrypto: string;
  footerData: string;
  footerDataCrypto: string;
  footerDisclaimer: string;
  footerOss: string;
  footerInspiredBefore: string;
  footerInspiredAfter: string;
  sources: Record<string, string>;
  notes: Record<string, string>;
  reasons: Record<string, string>;
}

export const en: Messages = {
  language: 'Language',
  navBoard: 'Board',
  navArch: 'Architecture',
  navManual: 'User Manual',
  docTitle: 'Crypto Order Flow · perpetual futures order flow',
  marketLong: 'Crypto perpetual futures',
  windows: {
    '24h': { label: '24h', scope: 'over the last 24 hours' },
    '4h': { label: '4h', scope: 'over the last 4 hours' },
    '1h': { label: '1h', scope: 'over the last hour' },
    '15m': { label: '15m', scope: 'over the last 15 minutes' },
  },
  universes: {
    top20: { label: 'Top 20', hint: 'the 20 most-traded perpetuals' },
    top40: { label: 'Top 40', hint: 'the 40 most-traded perpetuals' },
    top80: { label: 'Top 80', hint: 'the 80 most-traded perpetuals' },
  },
  sectors: {
    majors: 'Majors',
    l1: 'Layer 1',
    l2: 'Layer 2',
    defi: 'DeFi',
    meme: 'Memes',
    ai: 'AI',
    rwa: 'RWA & Oracles',
    exchange: 'Exchange',
    payments: 'Payments',
    other: 'Other',
  },
  buildUp: {
    short: {
      LONG_BUILD: 'Long build-up',
      SHORT_COVER: 'Short covering',
      SHORT_BUILD: 'Short build-up',
      LONG_UNWIND: 'Long unwinding',
      NEUTRAL: 'No new positions',
    },
    full: {
      LONG_BUILD: 'Long build-up',
      SHORT_COVER: 'Short covering',
      SHORT_BUILD: 'Short build-up',
      LONG_UNWIND: 'Long unwinding',
      NEUTRAL: 'No change in participation',
    },
  },
  copyAi: 'Copy for AI',
  copyAiTitle: 'Copy the board as text for an AI chat',
  saveImage: 'Save image',
  saving: 'Saving…',
  toggleTheme: 'Toggle theme',
  searchPlaceholder: 'Search ticker  /',
  searchAria: 'Search a crypto ticker or name',
  selectAsset: 'Assets',
  selectAssetAria: 'Select a crypto asset from the dropdown list',
  filterAssets: 'Filter ticker or name…',
  clearSelection: 'Clear selection',
  noMatches: 'No matching assets',
  openFullDetail: 'Full detail',
  selectedAssetLabel: 'Selected asset',
  candlesLabel: '5m candles & levels',
  toastImageFail: 'Could not make the image in this browser. A screenshot works just as well.',
  toastCopied: 'Copied. Paste it into ChatGPT, Claude or any AI chat and ask your question.',
  toastClipboard: 'Your browser blocked the clipboard. Open /api/flow/crypto?format=text instead.',
  hint: 'Hover any line, tile or sector · click for the full reading · press / to search',
  demoTitle: 'simulated demo market',
  demoNoServerLead: 'This is the ',
  demoNoServerMid: '. For live crypto',
  demoNoServerTail: ' data, start the board with ',
  demoNoServerEnd: ' (see the README).',
  demoAskedLead: 'This is the ',
  demoAskedMid: ' (prices are made up). Remove ',
  demoAskedEnd: ' from the address for live data.',
  demoFailLead: 'This is the ',
  demoFailMid: ' because live data could not be loaded: ',
  demoFailEnd: '.',
  demoRunLead: 'This is the ',
  demoRunMid: ' (made-up prices). For live data, stop it and run ',
  demoRunEnd: '.',
  updatedNow: 'updated just now',
  updatedMin: 'updated {min} min ago',
  live: 'Live',
  exchangeLabel: 'Exchange',
  exchangeAuto: 'Auto (failover)',
  cryptoLine: '{source} · {count} perpetuals · trading 24/7',
  loadingCrypto: 'Reading the most-traded perpetual futures…',
  loadingConnect: 'Connecting to the server…',
  up: 'up',
  flat: 'flat',
  down: 'down',
  ofCount: 'of {count}',
  asOf: 'As of {time}',
  windowLine: '{label} window {scope}',
  leading: 'Leading',
  lagging: 'Lagging',
  spread: 'SPREAD OF THE {label}',
  beyond: '{count} beyond',
  sectorTip: '{label}: {up} up, {flat} flat, {down} down',
  now: 'now',
  bullishCount: '▲ BULLISH {count}',
  bearishCount: '▼ BEARISH {count}',
  rangeboundCount: 'Rangebound {count}',
  moreCount: '+{count} more',
  noneMoved: 'every name moved past ±{floor}%',
  moreBullish: 'more bullish',
  moreBearish: 'more bearish',
  benchmarkTitle: '{symbol}, the benchmark',
  convictionTip: '{held} of {counted} checks of conviction hold',
  trend15m: '15m trend: {pct}',
  sideBullish: 'Bullish',
  sideBearish: 'Bearish',
  sideRange: 'Rangebound',
  rankSideBull: 'bullish',
  rankSideBear: 'bearish',
  support: 'Support',
  zone: 'Zone',
  resistance: 'Resistance',
  puts: 'PUTS',
  calls: 'CALLS',
  noProfile: 'no profile',
  close: 'Close',
  detailAria: '{symbol} detail',
  ledeFlat: 'Moved less than ±{floor}% {scope}, so it sits on the zero bar.',
  ledeRank: '{buildUp} {scope}. Rank #{rank} of {count} {side}; {held} of {counted} checks of conviction hold.',
  whyRank: 'Why it ranks here',
  readings: 'Readings',
  statBuildUp: 'Build-up',
  statOi: 'Open interest',
  statFunding: 'Funding',
  statTaker: 'Taker buys',
  takerShare: '{pct}% of volume',
  statSupport: 'Support',
  statResistance: 'Resistance',
  statZone: 'Zone',
  statSector: 'Sector',
  legendSupportOptions: 'Support (put wall)',
  legendSupportVolume: 'Support (volume shelf)',
  legendResistanceOptions: 'Resistance (call wall)',
  legendResistanceVolume: 'Resistance (volume shelf)',
  legendSupport: 'Support',
  legendResistance: 'Resistance',
  legendZoneCrypto: 'Zone: where the most open interest was added with the move',
  notAdvice: 'Readings, not advice.',
  checksWord: 'checks',
  levelLine: 'S {support} · R {resistance}',
  guideTitle: 'How to interpret the charts',
  guideSubtitle: 'Each region of the board answers a distinct market question, moving left to right from broad breadth to individual execution levels.',
  guideItems: [
    {
      title: '1. Top Spread & Sectors',
      body: 'The horizontal spread maps every perpetual from −max% to +max% around 0% (the diamond ◆ is BTC). Below it, sectors are sorted by median return, with split bars showing the share of bullish, flat, and bearish names.',
    },
    {
      title: '2. 0% Paths & Tunnels',
      body: 'Every curve starts at 0% at the beginning of the window (24h, 4h, or 1h). Assets breaking higher flow through the green tunnel, losers drop through the red tunnel, and flat names remain on the middle bar.',
    },
    {
      title: '3. Tiles, Build-Up & 15m Arrow',
      body: 'Tiles show the window % return, Open Interest regime (filled dot = new positions opening; hollow ring = positions closing), and the bottom-right ↑/↓ arrow indicating immediate 15-minute price direction.',
    },
    {
      title: '4. Profiles, Candles, Volume Density & S/R',
      body: 'Tall movers display Put/Call OI walls or 48h volume shelves. Selected assets show 5m candles with the Volume Profile indicator directly below, highlighting POC, 70% Value Area, and Support/Resistance nodes.',
    },
  ],
  trendIndexTitle: 'Trend Strength Index',
  trendRegimeBull: 'Bullish Trend',
  trendRegimeBear: 'Bearish Trend',
  trendRegimeRange: 'Rangebound Consolidation',
  trendCompMove: 'Move',
  trendCompRange: 'Tightness',
  trendCompOi: 'OI',
  trendCompChecks: 'Checks',
  trendCompShort: '15m',
  tradingSectionTitle: 'Trading Options by Asset',
  tradingSectionSubtitle: 'Current tactical setups generated from order flow, Open Interest build-up, 15m momentum, and S/R structure.',
  tradingAssetPicker: 'Active asset',
  tradingEntry: 'Entry',
  tradingStop: 'Stop / Inval.',
  tradingTarget: 'Target',
  tradingRr: 'R:R',
  tradingFit: 'Confluence',
  tradingTrigger: 'Trigger',
  tradingDisclaimer: 'Algorithmic scenarios derived from live market readings. Informational only, not investment advice.',
  actionWait: 'WAIT',
  vpTitle: 'Volume Profile by Price Level',
  vpSubtitle: 'Volume density across traded levels · POC & 70% Value Area',
  vpPoc: 'POC',
  vpVa: 'VA 70%',
  vpBuy: 'Buy vol',
  vpSell: 'Sell vol',
  vpSpot: 'Spot',
  vpHoverHint: 'Hover any level bar to inspect volume density',
  vpDensity: 'Density',
  vpRolePoc: 'Point of Control (Peak Volume)',
  vpRoleSup: 'Support Confluence',
  vpRoleRes: 'Resistance Confluence',
  vpRoleHvn: 'High Volume Node (S/R Magnet)',
  vpRoleVa: 'Inside 70% Value Area',
  vpRoleLvn: 'Low Volume Node (Fast Transit)',
  footerHowTitle: 'How to read it.',
  footerHow: 'Every perpetual starts at 0% at the beginning of the window. Names going up rise above the zero line and run through the green tunnel; names going down fall below it through the red one; names that barely moved end on the middle bar.',
  footerHowCrypto: 'The build-up label compares price with open interest (how many futures positions are open): long build-up = price up and new positions; short covering = price up as shorts close; short build-up = price down and new positions; long unwinding = price down as longs close.',
  footerData: 'Data:',
  footerDataCrypto: 'Binance, Bybit, OKX or Gate.io public perpetual futures data; Deribit options for BTC and ETH.',
  footerDisclaimer: 'For information only, not investment advice.',
  footerOss: 'Open source (MIT):',
  footerInspiredBefore: 'Board idea inspired by',
  footerInspiredAfter: ' by Mr. Chartist.',
  sources: {},
  notes: {},
  reasons: {},
};

export const es: Messages = {
  language: 'Idioma',
  navBoard: 'Tablero',
  navArch: 'Arquitectura',
  navManual: 'Manual de Usuario',
  docTitle: 'Crypto Order Flow · flujo de órdenes en perpetuos',
  marketLong: 'Futuros perpetuos cripto',
  windows: {
    '24h': { label: '24h', scope: 'en las últimas 24 horas' },
    '4h': { label: '4h', scope: 'en las últimas 4 horas' },
    '1h': { label: '1h', scope: 'en la última hora' },
    '15m': { label: '15m', scope: 'en los últimos 15 minutos' },
  },
  universes: {
    top20: { label: 'Top 20', hint: 'los 20 perpetuos más negociados' },
    top40: { label: 'Top 40', hint: 'los 40 perpetuos más negociados' },
    top80: { label: 'Top 80', hint: 'los 80 perpetuos más negociados' },
  },
  sectors: {
    majors: 'Majors',
    l1: 'Capa 1',
    l2: 'Capa 2',
    defi: 'DeFi',
    meme: 'Memes',
    ai: 'IA',
    rwa: 'RWA y Oráculos',
    exchange: 'Exchanges',
    payments: 'Pagos',
    other: 'Otros',
  },
  buildUp: {
    short: {
      LONG_BUILD: 'Acum. larga',
      SHORT_COVER: 'Cierre cortos',
      SHORT_BUILD: 'Acum. corta',
      LONG_UNWIND: 'Cierre largos',
      NEUTRAL: 'Sin cambios',
    },
    full: {
      LONG_BUILD: 'Acumulación larga',
      SHORT_COVER: 'Recompra de cortos',
      SHORT_BUILD: 'Acumulación corta',
      LONG_UNWIND: 'Liquidación de largos',
      NEUTRAL: 'Sin cambio de participación',
    },
  },
  copyAi: 'Copiar para IA',
  copyAiTitle: 'Copia el tablero en texto para consultarlo en un chat de IA',
  saveImage: 'Guardar imagen',
  saving: 'Guardando…',
  toggleTheme: 'Cambiar tema',
  searchPlaceholder: 'Buscar ticker  /',
  searchAria: 'Buscar un símbolo o criptomoneda',
  selectAsset: 'Activos',
  selectAssetAria: 'Seleccionar un criptoactivo de la lista desplegable',
  filterAssets: 'Filtrar ticker o nombre…',
  clearSelection: 'Quitar selección',
  noMatches: 'Sin resultados',
  openFullDetail: 'Detalle completo',
  selectedAssetLabel: 'Activo seleccionado',
  candlesLabel: 'Velas 5m y niveles',
  toastImageFail: 'No se pudo generar la imagen en este navegador. Puedes usar una captura de pantalla.',
  toastCopied: 'Copiado. Pégalo en tu chat de IA para analizar el flujo del mercado.',
  toastClipboard: 'El navegador bloqueó el portapapeles. Abre /api/flow/crypto?format=text en su lugar.',
  hint: 'Pasa el cursor sobre líneas, tiles o sectores · haz clic para ver el detalle · pulsa / para buscar',
  demoTitle: 'mercado demo simulado',
  demoNoServerLead: 'Este es el ',
  demoNoServerMid: '. Para ver datos cripto en vivo',
  demoNoServerTail: ', inicia el tablero con ',
  demoNoServerEnd: ' (ver README).',
  demoAskedLead: 'Este es el ',
  demoAskedMid: ' (precios simulados). Quita ',
  demoAskedEnd: ' de la dirección para ver datos reales.',
  demoFailLead: 'Este es el ',
  demoFailMid: ' porque no se pudieron cargar los datos en vivo: ',
  demoFailEnd: '.',
  demoRunLead: 'Este es el ',
  demoRunMid: ' (precios simulados). Para datos reales, detenlo y ejecuta ',
  demoRunEnd: '.',
  updatedNow: 'actualizado ahora mismo',
  updatedMin: 'actualizado hace {min} min',
  live: 'En vivo',
  exchangeLabel: 'Exchange',
  exchangeAuto: 'Auto (conmutación)',
  cryptoLine: '{source} · {count} perpetuos · mercado 24/7',
  loadingCrypto: 'Leyendo los futuros perpetuos más negociados…',
  loadingConnect: 'Conectando con el servidor…',
  up: 'al alza',
  flat: 'en rango',
  down: 'a la baja',
  ofCount: 'de {count}',
  asOf: 'A las {time}',
  windowLine: 'Ventana {label} · {scope}',
  leading: 'Liderando',
  lagging: 'Rezagado',
  spread: 'DISTRIBUCIÓN {label}',
  beyond: '{count} fuera',
  sectorTip: '{label}: {up} al alza, {flat} en rango, {down} a la baja',
  now: 'ahora',
  bullishCount: '▲ ALCISTAS {count}',
  bearishCount: '▼ BAJISTAS {count}',
  rangeboundCount: 'En rango {count}',
  moreCount: '+{count} más',
  noneMoved: 'todos superaron ±{floor}%',
  moreBullish: 'más alcistas',
  moreBearish: 'más bajistas',
  benchmarkTitle: '{symbol}, activo de referencia',
  convictionTip: 'Se cumplen {held} de {counted} comprobaciones de convicción',
  trend15m: 'Tendencia 15m: {pct}',
  sideBullish: 'Alcista',
  sideBearish: 'Bajista',
  sideRange: 'En rango',
  rankSideBull: 'alcistas',
  rankSideBear: 'bajistas',
  support: 'Soporte',
  zone: 'Zona',
  resistance: 'Resistencia',
  puts: 'PUTS',
  calls: 'CALLS',
  noProfile: 'sin perfil',
  close: 'Cerrar',
  detailAria: 'Detalle de {symbol}',
  ledeFlat: 'Varió menos de ±{floor}% {scope}, por eso queda en la barra central.',
  ledeRank: '{buildUp} {scope}. Puesto #{rank} de {count} {side}; cumple {held} de {counted} comprobaciones de convicción.',
  whyRank: 'Por qué ocupa este lugar',
  readings: 'Lecturas',
  statBuildUp: 'Build-up',
  statOi: 'Open interest',
  statFunding: 'Funding',
  statTaker: 'Compras taker',
  takerShare: '{pct}% del volumen',
  statSupport: 'Soporte',
  statResistance: 'Resistencia',
  statZone: 'Zona',
  statSector: 'Sector',
  legendSupportOptions: 'Soporte (put wall)',
  legendSupportVolume: 'Soporte (nodo de volumen)',
  legendResistanceOptions: 'Resistencia (call wall)',
  legendResistanceVolume: 'Resistencia (nodo de volumen)',
  legendSupport: 'Soporte',
  legendResistance: 'Resistencia',
  legendZoneCrypto: 'Zona: tramo donde entró mayor open interest a favor del movimiento',
  notAdvice: 'Lecturas informativas, no asesoría financiera.',
  checksWord: 'checks',
  levelLine: 'S {support} · R {resistance}',
  guideTitle: 'Cómo interpretar los gráficos',
  guideSubtitle: 'Cada bloque del tablero responde a una pregunta distinta sobre el mercado, leyendo de izquierda a derecha desde la amplitud general hasta los niveles clave.',
  guideItems: [
    {
      title: '1. Distribución superior y Sectores',
      body: 'El eje superior ubica cada perpetuo desde −max% hasta +max% alrededor del 0% (el rombo ◆ marca a BTC). Debajo, los sectores se ordenan por su mediana y su barra muestra la proporción de activos alcistas, planos y bajistas.',
    },
    {
      title: '2. Trayectorias desde 0% y Túneles',
      body: 'Todas las curvas parten del 0% al inicio de la ventana (24h, 4h o 1h). Quienes suben pasan por el túnel verde, quienes caen por el rojo, y los activos con movimiento menor quedan en la barra central.',
    },
    {
      title: '3. Tiles, Build-Up y Flecha 15m',
      body: 'Cada tile muestra el % de la ventana, el régimen de Open Interest (punto relleno = apertura de nuevas posiciones; anillo hueco = cierre de posiciones) y la flecha ↑/↓ inferior derecha con la dirección inmediata de los últimos 15 minutos.',
    },
    {
      title: '4. Perfiles, Velas, Densidad de Volumen y S/R',
      body: 'Los perfiles altos muestran muros Put/Call OI o nodos de volumen de 48h. Debajo del gráfico principal de velas 5m se despliega el indicador de Perfil de Volumen por nivel de precio (POC, Área de Valor 70% y zonas S/R).',
    },
  ],
  trendIndexTitle: 'Índice de Fuerza de Tendencia',
  trendRegimeBull: 'Tendencia Alcista',
  trendRegimeBear: 'Tendencia Bajista',
  trendRegimeRange: 'Fuerza en Rango',
  trendCompMove: 'Impulso',
  trendCompRange: 'Compresión',
  trendCompOi: 'OI',
  trendCompChecks: 'Checks',
  trendCompShort: '15m',
  tradingSectionTitle: 'Opciones de Trading por activo',
  tradingSectionSubtitle: 'Escenarios operativos para el momento actual calculados según el flujo de órdenes, acumulación de OI, impulso de 15m y niveles S/R.',
  tradingAssetPicker: 'Activo analizado',
  tradingEntry: 'Entrada',
  tradingStop: 'Stop / Inval.',
  tradingTarget: 'Objetivo',
  tradingRr: 'Ratio R:R',
  tradingFit: 'Afinidad',
  tradingTrigger: 'Gatillo',
  tradingDisclaimer: 'Escenarios algorítmicos derivados de las lecturas actuales del mercado. Solo informativo, no constituye recomendación de inversión.',
  actionWait: 'ESPERAR',
  vpTitle: 'Perfil de Volumen por Precio',
  vpSubtitle: 'Densidad de volumen por nivel · POC y Área de Valor 70%',
  vpPoc: 'POC',
  vpVa: 'VA 70%',
  vpBuy: 'Vol. compra',
  vpSell: 'Vol. venta',
  vpSpot: 'Actual',
  vpHoverHint: 'Pasa el cursor sobre cualquier barra para ver la densidad de volumen',
  vpDensity: 'Densidad',
  vpRolePoc: 'Point of Control (Máximo Volumen)',
  vpRoleSup: 'Confluencia de Soporte',
  vpRoleRes: 'Confluencia de Resistencia',
  vpRoleHvn: 'Nodo Alto Volumen (Imán S/R)',
  vpRoleVa: 'Dentro del Área de Valor 70%',
  vpRoleLvn: 'Nodo Bajo Volumen (Tránsito rápido)',
  footerHowTitle: 'Cómo leerlo.',
  footerHow: 'Cada perpetuo parte desde 0% al inicio de la ventana. Los que suben avanzan por encima de la línea cero y cruzan el túnel verde; los que caen bajan por el túnel rojo; los que apenas varían quedan en la barra central.',
  footerHowCrypto: 'La etiqueta de build-up cruza precio y open interest (contratos abiertos): acumulación larga = precio sube con nuevos contratos; cierre de cortos = precio sube mientras cierran cortos; acumulación corta = precio baja con nuevos contratos; liquidación de largos = precio baja al cerrarse largos.',
  footerData: 'Datos:',
  footerDataCrypto: 'Datos públicos de futuros perpetuos de Binance, Bybit, OKX o Gate.io; opciones de Deribit para BTC y ETH.',
  footerDisclaimer: 'Solo informativo, no constituye recomendación de inversión.',
  footerOss: 'Código abierto (MIT):',
  footerInspiredBefore: 'Idea visual inspirada en',
  footerInspiredAfter: ' de Mr. Chartist.',
  sources: {
    'Demo market': 'Mercado simulado',
    'Binance perps': 'Binance perpetuos',
    'Bybit perps': 'Bybit perpetuos',
    'OKX perps': 'OKX perpetuos',
    'Gate.io perps': 'Gate.io perpetuos',
  },
  notes: {
    'simulated prices': 'precios simulados',
  },
  reasons: {
    'the server could not load this market': 'el servidor no pudo cargar el mercado cripto',
    'the crypto board is turned off in the settings': 'el tablero cripto está desactivado en la configuración',
    'no source': 'sin fuente de datos',
    'demo mode (simulated prices)': 'modo demo (precios simulados)',
  },
};
