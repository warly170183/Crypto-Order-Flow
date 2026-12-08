# Crypto Order Flow (radar de Titán)

App local que corre en tu PC. Muestra el radar de los perpetuos USDT de OKX (tablero de 24 h, 4 h y 1 h) y, al abrir una moneda, su order flow: footprint, delta, CVD, perfil de operaciones y libro de órdenes. Solo usa datos públicos de OKX (y opciones de Deribit para BTC y ETH). No hay datos de demostración.

## Instalar y abrir

1. Ejecuta `instalar.bat` (la primera vez). Si no tienes Node.js 22, descarga una copia portátil dentro de esta carpeta y comprueba su huella oficial.
2. Ejecuta `iniciar.bat`. Abre el navegador en `http://127.0.0.1:4350`. Si ya hay una copia abierta, solo abre el navegador en ella.
3. Cierra la ventana negra para parar la app.

La carpeta se puede copiar a otro sitio: vuelve a ejecutar `instalar.bat` allí.

## Usarla

- Tablero: el radar de las 40 monedas más negociadas (Top 20, 40 u 80). Pulsa `/` para buscar.
- Haz clic en una moneda: ventana con velas, perfil de volumen de 48 h y debajo el panel **Order flow**.
- Panel Order flow: vela (1 m, 5 m, 15 m, 1 h), agrupación de precio (auto o ticks), desequilibrio (2:1 a 5:1) y horas de historia a recuperar (1 a 12, por defecto 4). Hasta 3 monedas a la vez; solo una pestaña recibe datos.
- Rayado en una vela = faltan operaciones. Panel gris = sin datos de OKX. No los leas como actuales.
- Con BTC la recuperación de 4 horas tarda unos 15 minutos (límite de peticiones de OKX); mientras tanto el panel se va llenando.

## Para Titán

Con la app abierta, estas rutas leen todo (solo lectura):

| Ruta | Contenido |
|---|---|
| `/api/health` | estado del radar y de las monedas abiertas |
| `/api/titan/radar` | `titan.radar.v1`: tablero de 24 h con lado, acumulación, comprobaciones y niveles |
| `/api/titan/orderflow` | `titan.orderflow.v1`: por cada moneda abierta en la app, estado de los datos, última vela de 5 m (delta, volumen, CVD, POC, desequilibrios), perfil y libro. `available:false` si no hay ninguna abierta; nunca inicia descargas |

`datos/runtime.json` dice en qué puerto está la app mientras corre. `node scripts/leer-titan.mjs` lee las tres rutas y las resume.

## Comprobar que los números son buenos

```
npm run comprobar-volumen -- BTC 1
```

Recupera una hora de operaciones, reconstruye las velas de 5 minutos y las compara con las velas oficiales de OKX. Diferencia esperada: menos de 0,1 % en cada vela.

## Desarrollo

`npm run dev` (con recarga), `npm test`, `npm run lint`, `npm run build`. Puerto 4350 (si está ocupado, el siguiente hasta el 4359). Solo atiende peticiones dirigidas a esta máquina.

Esto es una herramienta de lectura de mercado, no una recomendación de inversión.
