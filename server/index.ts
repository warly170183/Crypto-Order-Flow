import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { APP_ID, VERSION, handleApi } from './api';
import { localHost } from './guard';
import { Radar } from './radar';
import { FlowHub } from './flow/hub';
import { handleFlow } from './flow/routes';
import { titanOrderflow, titanRadar } from './titan';
import { okxClient } from './okx/http';

const ROOT = resolve(import.meta.dirname, '..');
const HOST = '127.0.0.1';
const FIRST_PORT = 4350;
const PORTS = 10;
const args = new Set(process.argv.slice(2));
const dev = args.has('--dev');

const log = (msg: string) => console.log(`[${new Date().toTimeString().slice(0, 8)}] ${msg}`);
const okx = okxClient();
const radar = new Radar({ log, okx });
// The two OKX socket addresses can be replaced for testing against a local stand-in.
const wsUrls = process.env.COF_WS_BUSINESS && process.env.COF_WS_PUBLIC ? { business: process.env.COF_WS_BUSINESS, public: process.env.COF_WS_PUBLIC } : undefined;
const hub = new FlowHub({ okx, log, urls: wsUrls });
const dist = resolve(ROOT, 'dist');
let port = FIRST_PORT;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function send(req: IncomingMessage, res: ServerResponse, status: number, body: string, type: string, headers: Record<string, string> = {}) {
  const gzip = body.length > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
  const payload = gzip ? gzipSync(body) : Buffer.from(body);
  res.writeHead(status, {
    'content-type': type,
    'content-length': payload.length,
    ...(gzip ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}),
    ...headers,
  });
  res.end(payload);
}

function onApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (handleFlow(req, res, url, { hub, radar, port: () => port, log })) return;
  const base = { 'cache-control': 'no-cache' };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(req, res, 405, JSON.stringify({ error: 'only GET' }), TYPES['.json'], base);
    return;
  }
  try {
    const r =
      url.pathname === '/api/titan/radar'
        ? titanRadar(radar, Date.now())
        : url.pathname === '/api/titan/orderflow'
          ? titanOrderflow(hub, url.searchParams, Date.now())
          : handleApi(url.pathname, url.searchParams, radar, req.headers['if-none-match'], { hub });
    const headers: Record<string, string> = { ...base, ...(r.etag ? { etag: r.etag } : {}) };
    if (r.status === 304) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    if (r.text) send(req, res, r.status, String(r.body), TYPES['.txt'], headers);
    else send(req, res, r.status, JSON.stringify(r.body, null, url.searchParams.has('pretty') ? 2 : 0), TYPES['.json'], headers);
  } catch (e) {
    log(`API error on ${url.pathname}: ${e instanceof Error ? e.stack : e}`);
    send(req, res, 500, JSON.stringify({ error: 'something went wrong; see the server log' }), TYPES['.json'], base);
  }
}

function onStatic(req: IncomingMessage, res: ServerResponse, url: URL) {
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    send(req, res, 400, 'Bad request', TYPES['.txt']);
    return;
  }
  let path = normalize(join(dist, decoded));
  if (path !== dist && !path.startsWith(dist + sep)) {
    send(req, res, 403, 'Forbidden', TYPES['.txt']);
    return;
  }
  if (!existsSync(path) || statSync(path).isDirectory()) path = join(dist, 'index.html');
  if (!existsSync(path)) {
    send(req, res, 500, 'The board has not been built yet. Run "npm run build" or "npm run dev".', TYPES['.txt']);
    return;
  }
  const ext = extname(path);
  const immutable = url.pathname.startsWith('/assets/');
  res.writeHead(200, {
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(path).on('error', () => res.destroy()).pipe(res);
}

/** The address of a copy of this app that is already running, if any. */
async function running(): Promise<string | null> {
  const found = await Promise.all(
    Array.from({ length: PORTS }, async (_, i) => {
      const url = `http://${HOST}:${FIRST_PORT + i}`;
      try {
        const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1500) });
        return ((await res.json()) as { appId?: string }).appId === APP_ID ? url : null;
      } catch {
        return null;
      }
    }),
  );
  return found.find(u => u != null) ?? null;
}

/** datos/runtime.json tells other programs (Titán) where this copy is listening; it is removed when it stops. */
const RUNTIME = join(ROOT, 'datos', 'runtime.json');
function writeRuntime(url: string) {
  try {
    mkdirSync(join(ROOT, 'datos'), { recursive: true });
    writeFileSync(RUNTIME, JSON.stringify({ appId: APP_ID, version: VERSION, url, port, pid: process.pid, startedAt: new Date().toISOString() }, null, 2));
    process.on('exit', clearRuntime);
  } catch (e) {
    log(`Could not write ${RUNTIME}: ${e instanceof Error ? e.message : e}`);
  }
}
function clearRuntime() {
  try {
    rmSync(RUNTIME, { force: true });
  } catch {
    /* nothing to remove */
  }
}

function openBrowser(url: string) {
  if (!args.has('--open')) return;
  const [cmd, rest] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd as string, rest as string[], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

const listen = (server: Server, at: number) =>
  new Promise<boolean>((ok, fail) => {
    const onError = (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' || e.code === 'EACCES' ? ok(false) : fail(e));
    server.once('error', onError);
    server.listen(at, HOST, () => {
      server.off('error', onError);
      ok(true);
    });
  });

async function main() {
  const already = await running();
  if (already) {
    console.log(`\n  Crypto Order Flow is already running at ${already}\n`);
    openBrowser(already);
    return;
  }

  let vite: { middlewares: (req: IncomingMessage, res: ServerResponse, next: () => void) => void; close: () => Promise<void> } | null = null;
  if (dev) {
    const { createServer: createVite } = await import('vite');
    vite = await createVite({ root: ROOT, server: { middlewareMode: true }, appType: 'spa' });
  } else if (!existsSync(join(dist, 'index.html'))) {
    console.error('\nThe board has not been built yet. Run: npm run build\n');
    process.exit(1);
  }

  const server = createServer((req, res) => {
    try {
      if (!localHost(req.headers.host, port)) {
        send(req, res, 403, 'Forbidden', TYPES['.txt']);
        return;
      }
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        onApi(req, res, url);
        return;
      }
      if (vite) {
        vite.middlewares(req, res, () => {
          res.writeHead(404);
          res.end();
        });
      } else {
        onStatic(req, res, url);
      }
    } catch (e) {
      log(`Bad request ${JSON.stringify(req.url)}: ${e instanceof Error ? e.message : e}`);
      if (!res.headersSent) send(req, res, 400, 'Bad request', TYPES['.txt']);
      else res.destroy();
    }
  });

  while (!(await listen(server, port))) {
    if (++port >= FIRST_PORT + PORTS) {
      console.error(`\nPorts ${FIRST_PORT} to ${port - 1} are all in use.\n`);
      process.exit(1);
    }
  }

  const link = `http://${HOST}:${port}`;
  console.log(`\n  Crypto Order Flow ${VERSION}${dev ? ' (dev)' : ''}\n  ${link}\n  Close this window to stop it.\n`);
  radar.start();
  writeRuntime(link);
  openBrowser(link);

  const shutdown = async () => {
    clearRuntime();
    radar.stop();
    hub.stopAll();
    await vite?.close();
    server.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void main();
