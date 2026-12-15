import http from 'node:http';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { health, prune, snapshot, takeDiff } from './state.ts';
import { startAdsb } from './adsb.ts';
import { startCameras, startCaltrans } from './caltrans.ts';
import { startMetro } from './metro.ts';

// The extract is static, so gzip each file once at startup (buildings is ~2 MB raw).
const GEO = new Map(
  ['airfield', 'roads', 'buildings', 'transit', 'land'].map((n) => [n, gzipSync(readFileSync(new URL(`../data/${n}.geojson`, import.meta.url)))]),
);

export function start(port: number) {
  const server = http.createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (path === '/health') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(health));
    }
    const geo = GEO.get(path.match(/^\/geo\/(\w+)\.geojson$/)?.[1] ?? '');
    if (geo) {
      res.setHeader('Content-Type', 'application/geo+json');
      res.setHeader('Content-Encoding', 'gzip'); // every browser accepts gzip
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.end(geo);
    }
    res.statusCode = 404;
    res.end();
  });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify(snapshot()));
    ws.on('message', () => ws.send('{"type":"pong"}')); // client pings keep proxies from closing idle sockets
  });
  const tick = setInterval(() => {
    prune('aircraft', 60_000);
    prune('vehicles', 60_000);
    prune('trains', 120_000);
    prune('freewaySegments', 300_000); // a detector that stops reporting should not leave its last color up
    prune('streetSegments', 300_000);
    const diff = takeDiff();
    if (!diff) return;
    const msg = JSON.stringify(diff);
    for (const c of wss.clients) if (c.readyState === c.OPEN) c.send(msg);
  }, 1000);
  server.on('close', () => clearInterval(tick));
  server.listen(port);
  return { server, wss };
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8080);
  start(port);
  startAdsb();
  startCaltrans();
  startCameras();
  startMetro();
  console.log(`little-lax backend on :${port}`);
}
