// LA Metro C and K Line train positions, streamed by Metro's public WebSocket (no key).
import { health, upsert } from './state.ts';

const URL = 'wss://api.metro.net/ws/LACMTA_Rail/vehicle_positions/803,807';
const BOX = { s: 33.88, w: -118.47, n: 33.99, e: -118.34 };
const LINE: Record<string, string> = { '803': 'C', '807': 'K' };

type Msg = { id: string; route_code: string; vehicle: { position: { latitude: number; longitude: number }; currentStatus?: string; stopId?: string } };

// One train record per message; the id lists the car numbers in the consist, e.g. "1188-1196".
export function parseTrain(msg: Msg) {
  const { latitude: lat, longitude: lon } = msg.vehicle.position;
  if (!(lat > BOX.s && lat < BOX.n && lon > BOX.w && lon < BOX.e)) return null;
  return { id: msg.id, lat, lon, line: LINE[msg.route_code] ?? msg.route_code, cars: msg.id.split('-').length, status: msg.vehicle.currentStatus };
}

export function startMetro(delay = 1000) {
  const ws = new WebSocket(URL);
  ws.onopen = () => (delay = 1000);
  ws.onmessage = (e) => {
    try {
      const train = parseTrain(JSON.parse(String(e.data)));
      health.metro = new Date().toISOString();
      if (train) upsert('trains', train.id, train);
    } catch (err) {
      console.error('metro message skipped:', (err as Error).message);
    }
  };
  // Reconnect with backoff, capped at a minute.
  ws.onclose = () => setTimeout(() => startMetro(Math.min(delay * 2, 60_000)), delay);
}
