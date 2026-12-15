// Caltrans District 7: freeway detector speeds (ATMS webupdate/webinit) and estimated street speeds.
// Format: https://cwwp2.dot.ca.gov/documentation/atms/webmap-readme-d3.txt
import { readFileSync } from 'node:fs';
import { poll, upsert } from './state.ts';

const D7 = 'https://cwwp2.dot.ca.gov/data/d7';
const BOX = { s: 33.89, w: -118.46, n: 33.98, e: -118.35 };
const FREE_FLOW = 65;
const STREET_DEFAULT_MPH: Record<string, number> = { trunk: 45, primary: 40, secondary: 35, tertiary: 30, motorway_link: 35 };

type Station = { id: string; route: string; dir: string; lat: number; lon: number };
type Road = { id: string; highway: string; ref?: string; maxspeed?: string; mid: [number, number]; dir: string };

// California State Plane Zone 5 (NAD83, EPSG:2229), x/y in thousands of US feet -> [lat, lon].
// webinit's own lat/lon columns are rounded to 2 decimals and sometimes wrong, so we use x/y.
export function zone5ToLatLon(xk: number, yk: number): [number, number] {
  const a = 6378137, f = 1 / 298.257222101, e = Math.sqrt(2 * f - f * f), ft = 1200 / 3937;
  const rad = Math.PI / 180, [p1, p2, p0, l0] = [34 + 2 / 60, 35 + 28 / 60, 33.5, -118].map((d) => d * rad);
  const m = (p: number) => Math.cos(p) / Math.sqrt(1 - (e * Math.sin(p)) ** 2);
  const t = (p: number) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const n = (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2)));
  const F = m(p1) / (n * t(p1) ** n), r0 = a * F * t(p0) ** n;
  const x = xk * 1000 * ft - 2_000_000, y = r0 - (yk * 1000 * ft - 500_000);
  const r = Math.hypot(x, y), tt = (r / (a * F)) ** (1 / n);
  let lat = Math.PI / 2 - 2 * Math.atan(tt);
  for (let i = 0; i < 5; i++) lat = Math.PI / 2 - 2 * Math.atan(tt * ((1 - e * Math.sin(lat)) / (1 + e * Math.sin(lat))) ** (e / 2));
  return [lat / rad, (Math.atan2(x, y) / n + l0) / rad];
}

export function parseWebinit(text: string): Station[] {
  const out = [];
  for (const line of text.split('\n')) {
    const tok = line.trim().split(/\s+/);
    if (tok[0] !== 'VDS' || tok.length < 11) continue;
    const [route, dir] = tok.slice(-8, -6);
    const [lat, lon] = zone5ToLatLon(Number(tok.at(-5)), Number(tok.at(-4)));
    if (lat > BOX.s && lat < BOX.n && lon > BOX.w && lon < BOX.e) out.push({ id: tok[1], route, dir, lat, lon });
  }
  return out;
}

// station id -> mph, skipping stations with no data (speed 0).
export function parseWebupdate(text: string) {
  const speeds = new Map<string, number>();
  for (const line of text.split('\n')) {
    const tok = line.trim().split(/\s+/);
    if (tok[0] === 'VDS' && Number(tok[3]) > 0) speeds.set(tok[1], Number(tok[3]));
  }
  return speeds;
}

const dist = (lat1: number, lon1: number, lat2: number, lon2: number) => Math.hypot((lat1 - lat2) * 111_000, (lon1 - lon2) * 92_000);

function loadRoads(): Road[] {
  type F = { properties: Record<string, string>; geometry: { coordinates: [number, number][] } };
  const { features } = JSON.parse(readFileSync(new URL('../data/roads.geojson', import.meta.url), 'utf8')) as { features: F[] };
  return features.map(({ properties: p, geometry: { coordinates: c } }) => {
    const [[lon1, lat1], [lon2, lat2]] = [c[0], c.at(-1)!];
    const ns = Math.abs(lat2 - lat1) * 111 > Math.abs(lon2 - lon1) * 92;
    const dir = ns ? (lat2 > lat1 ? 'N' : 'S') : lon2 > lon1 ? 'E' : 'W';
    const [lon, lat] = c[Math.floor(c.length / 2)];
    return { id: p.id, highway: p.highway, ref: p.ref, maxspeed: p.maxspeed, mid: [lat, lon], dir };
  });
}

function nearest(stations: Station[], [lat, lon]: [number, number]) {
  let best: Station | undefined, bestD = Infinity;
  for (const s of stations) {
    const d = dist(lat, lon, s.lat, s.lon);
    if (d < bestD) [best, bestD] = [s, d];
  }
  return { station: best, d: bestD };
}

// Freeway ways take the nearest same-route, same-direction station. Streets get maxspeed scaled by
// how congested the nearest freeway station is: a rough proxy, labelled as estimated in the UI.
export function segmentSpeeds(roads: Road[], stations: Station[], speeds: Map<string, number>) {
  const live = stations.filter((s) => speeds.has(s.id));
  const freeways: [string, Record<string, unknown>][] = [];
  const streets: [string, Record<string, unknown>][] = [];
  for (const r of roads) {
    if (r.highway === 'motorway') {
      const cands = live.filter((s) => r.ref?.split(/[ ;]/).includes(s.route) && s.dir === r.dir);
      const { station, d } = nearest(cands, r.mid);
      if (station && d < 2000) freeways.push([r.id, { speed: speeds.get(station.id), station: station.id }]);
    } else if (r.highway in STREET_DEFAULT_MPH) {
      const { station } = nearest(live, r.mid);
      if (!station) continue;
      const limit = parseInt(r.maxspeed ?? '') || STREET_DEFAULT_MPH[r.highway];
      const ratio = Math.min(1, speeds.get(station.id)! / FREE_FLOW);
      streets.push([r.id, { speed: Math.round(limit * ratio), limit, estimated: true }]);
    }
  }
  return { freeways, streets };
}

export function startCaltrans() {
  const roads = loadRoads();
  let stations: Station[] = [];
  let stationsAt = 0;
  poll('caltrans', 60_000, async () => {
    if (Date.now() - stationsAt > 86_400_000) {
      stations = parseWebinit(await fetchText(`${D7}/atms/webinit.txt`));
      stationsAt = Date.now();
    }
    const { freeways, streets } = segmentSpeeds(roads, stations, parseWebupdate(await fetchText(`${D7}/atms/webupdate.txt`)));
    for (const [id, v] of freeways) upsert('freewaySegments', id, v);
    for (const [id, v] of streets) upsert('streetSegments', id, v);
  });
}

type Cctv = { index: string; inService: string; location: { locationName: string; latitude: string; longitude: string }; imageData: { static: { currentImageURL: string } } };

// Cameras near LAX. Stills are linked, never proxied or stored (see SPIKES.md item 5).
export function parseCameras(json: { data: { cctv: Cctv }[] }) {
  return json.data
    .map(({ cctv: c }) => ({ id: c.index, name: c.location.locationName, lat: Number(c.location.latitude), lon: Number(c.location.longitude), image: c.imageData.static.currentImageURL, inService: c.inService === 'true' }))
    .filter((c) => c.inService && c.image && c.lat > BOX.s && c.lat < BOX.n && c.lon > BOX.w && c.lon < BOX.e);
}

export function startCameras() {
  poll('caltrans-cameras', 86_400_000, async () => {
    const res = await fetch(`${D7}/cctv/cctvStatusD07.json`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`cctv ${res.status}`);
    for (const { id, inService, ...cam } of parseCameras(await res.json())) upsert('cameras', id, cam);
  });
}

async function fetchText(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.text();
}
