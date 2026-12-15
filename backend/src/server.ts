import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { health, prune, snapshot, takeDiff } from './state.ts';
import { startAdsb } from './adsb.ts';
import { startCameras, startCaltrans } from './caltrans.ts';

export function start(port: number) {
  const server = http.createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (path === '/health') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(health));
    }
    const geo = path.match(/^\/geo\/(airfield|roads)\.geojson$/);
    if (geo) {
      res.setHeader('Content-Type', 'application/geo+json');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      try {
        return res.end(await readFile(new URL(`../data/${geo[1]}.geojson`, import.meta.url)));
      } catch {
        res.statusCode = 500;
        return res.end();
      }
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
  console.log(`little-lax backend on :${port}`);
}
