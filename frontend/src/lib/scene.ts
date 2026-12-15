// Everything that moves is drawn on one canvas over the map, every frame: cars per lane, trains,
// airfield vehicles and aircraft. MapLibre draws the static ground underneath.
import type { Map as MapLibre } from 'maplibre-gl';
import { silhouette, specFor } from './aircraft.ts';
import type { State } from './live.ts';

export const INK = { ground: '#d5dde2', navy: '#1f2a44', white: '#fbfaf6', yellow: '#f2b705', red: '#d6402b' };
export const LAX = { lon: -118.4081, lat: 33.9425 };
const M_LAT = 111_320;
const M_LON = 92_300; // metres per degree of longitude at LAX
const FREE_FLOW_MPH = 70;
const JAM_MPH = 30; // segments below this get the red jam stripe

type Line = { id: string; pts: [number, number][]; cum: number[]; length: number; lanes: number };
type Feature = { properties: Record<string, any>; geometry: { type: string; coordinates: any } };
export type Hit = { kind: 'aircraft' | 'trains' | 'cameras'; id: string };

// Lane width in screen pixels: true width when zoomed in, a readable minimum when zoomed out.
// The road layer's line-width uses these stops with MapLibre's base-2 exponential interpolation,
// reproduced here, so cars sit inside their road.
export const LANE_STOPS: [number, number][] = [[12, 1.6], [16, 1.9], [17, 3.7], [20, 30]];
export function laneWidth(z: number) {
	if (z <= LANE_STOPS[0][0]) return LANE_STOPS[0][1];
	for (let i = 1; i < LANE_STOPS.length; i++) {
		const [z0, w0] = LANE_STOPS[i - 1], [z1, w1] = LANE_STOPS[i];
		if (z <= z1) return w0 + (w1 - w0) * ((2 ** (z - z0) - 1) / (2 ** (z1 - z0) - 1));
	}
	return LANE_STOPS.at(-1)![1];
}
// MapLibre only allows zoom at the top of an interpolate, so the lane count multiplies each stop.
export const roadWidthExpression = (extra = 0) => [
	'interpolate', ['exponential', 2], ['zoom'],
	...LANE_STOPS.flatMap(([z, w]) => [z, ['+', ['*', ['coalesce', ['to-number', ['get', 'lanes']], 1], w], extra]]),
];

function line(id: string, pts: [number, number][], lanes: number): Line {
	const cum = [0];
	for (let i = 1; i < pts.length; i++) {
		const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
		cum.push(cum[i - 1] + Math.hypot((x1 - x0) * M_LON, (y1 - y0) * M_LAT));
	}
	return { id, pts, cum, length: cum.at(-1)!, lanes };
}

// Stable pseudo-random 0..1 so each car keeps its own gap.
const jitter = (a: number, b: number) => {
	const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
	return x - Math.floor(x);
};

// Greenshields: cars per km per lane rise as speed falls, from ~6 in free flow to ~110 stopped.
export function density(mph: number) {
	return Math.max(6, 110 * (1 - Math.min(mph, FREE_FLOW_MPH) / FREE_FLOW_MPH));
}

// Vehicle mix on LA freeways (share, length in metres, colour index or -1 for a random car colour).
export const VEHICLE_COLORS = [INK.white, '#c3c9cf', '#7d8796', INK.navy, INK.yellow];
const MIX = [
	{ share: 0.72, length: 4.6, color: -1 },
	{ share: 0.12, length: 5.6, color: -1 }, // pickups and SUVs
	{ share: 0.03, length: 4.8, color: 4 }, // taxis and rideshare airport runs
	{ share: 0.06, length: 8.5, color: 0 }, // box trucks
	{ share: 0.05, length: 19, color: 3, semi: true },
	{ share: 0.02, length: 12, color: 0 } // shuttle buses
];
function vehicleKind(r: number) {
	for (const k of MIX) if ((r -= k.share) < 0) return k;
	return MIX[0];
}

// Rotated rectangle centred on (x, y) along direction (ux, uy).
function quad(p: Path2D, x: number, y: number, ux: number, uy: number, L: number, W: number) {
	const lx = (ux * L) / 2, ly = (uy * L) / 2, wx = (-uy * W) / 2, wy = (ux * W) / 2;
	p.moveTo(x + lx + wx, y + ly + wy);
	p.lineTo(x + lx - wx, y + ly - wy);
	p.lineTo(x - lx - wx, y - ly - wy);
	p.lineTo(x - lx + wx, y - ly + wy);
	p.closePath();
}

// A polyline offset sideways by `off` pixels (positive = right of travel direction).
function offsetLine(p: Path2D, pts: { x: number; y: number }[], off: number) {
	for (let i = 0; i < pts.length; i++) {
		const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
		const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
		const x = pts[i].x - (dy / len) * off, y = pts[i].y + (dx / len) * off;
		if (i) p.lineTo(x, y);
		else p.moveTo(x, y);
	}
}

export function createScene(map: MapLibre, canvas: HTMLCanvasElement, roads: Feature[], transit: Feature[]) {
	const ctx = canvas.getContext('2d')!;
	const freeways = roads
		.filter((f) => f.properties.highway === 'motorway' || f.properties.highway === 'motorway_link')
		.map((f) => line(f.properties.id, f.geometry.coordinates, Number(f.properties.lanes) || (f.properties.highway === 'motorway' ? 4 : 1)));
	const rails = transit.filter((f) => f.geometry.type === 'LineString').map((f) => line(f.properties.id, f.geometry.coordinates, 1));
	const stations = transit.filter((f) => f.geometry.type === 'Point');
	const shields = ['I 405', 'I 105'].map((ref) => {
		const way = freeways.filter((w) => roads.find((f) => f.properties.id === w.id)?.properties.ref === ref).sort((a, b) => b.length - a.length)[0];
		return { num: ref.slice(2), at: way?.pts[Math.floor(way.pts.length / 2)] };
	});

	const trainShown = new Map<string, { from: [number, number]; to: [number, number]; at: number; every: number }>();
	const planeShown = new Map<string, { lon: number; lat: number; hdg: number; alt: number; at: number }>();
	let hits: { hit: Hit; x: number; y: number }[] = [];

	// Nearest point on a Metro track (the people mover excluded) and the track's bearing there.
	const metro = rails.filter((r) => transit.find((f) => f.properties.id === r.id)?.properties.railway === 'light_rail');
	function onTrack(lon: number, lat: number) {
		let best = { d: Infinity, lon, lat, bearing: 0 };
		for (const r of metro)
			for (let i = 1; i < r.pts.length; i++) {
				const [x0, y0] = r.pts[i - 1], [x1, y1] = r.pts[i];
				const ax = (x1 - x0) * M_LON, ay = (y1 - y0) * M_LAT;
				const u = Math.min(Math.max((((lon - x0) * M_LON) * ax + ((lat - y0) * M_LAT) * ay) / (ax * ax + ay * ay || 1), 0), 1);
				const px = x0 + (x1 - x0) * u, py = y0 + (y1 - y0) * u;
				const d = Math.hypot((px - lon) * M_LON, (py - lat) * M_LAT);
				if (d < best.d) best = { d, lon: px, lat: py, bearing: Math.atan2(ax, ay) };
			}
		return best.d < 150 ? best : { ...best, lon, lat };
	}

	function draw(state: State, selected: Hit | null, arrivals: Map<string, number>, now: number) {
		const dpr = devicePixelRatio || 1;
		const { clientWidth: w, clientHeight: h } = canvas;
		if (canvas.width !== w * dpr || canvas.height !== h * dpr) [canvas.width, canvas.height] = [w * dpr, h * dpr];
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, w, h);
		hits = [];

		const z = map.getZoom();
		const pxPerM = 2 ** z / (156_543.03 * Math.cos((LAX.lat * Math.PI) / 180));
		const ex = Math.min(Math.max(2 ** (16.5 - z), 1), 10); // aircraft and trains drawn larger when zoomed out
		const pitch = (map.getPitch() * Math.PI) / 180;
		const bearing = (map.getBearing() * Math.PI) / 180;
		const proj = (lon: number, lat: number) => map.project([lon, lat]);
		const onScreen = (x: number, y: number, pad = 60) => x > -pad && y > -pad && x < w + pad && y < h + pad;

		// Freeways: lane markings when close, a red jam stripe at any zoom, and every vehicle in every lane.
		const lw = laneWidth(z);
		const detailed = lw >= 2.6;
		const t = now / 1000;
		const bodies = VEHICLE_COLORS.map(() => new Path2D());
		const glass = new Path2D();
		const lanesDash = new Path2D(), edgeYellow = new Path2D(), edgeWhite = new Path2D(), jam = new Path2D();
		for (const f of freeways) {
			const seg = state.freewaySegments?.[f.id];
			if (f.length < 1) continue;
			const sp = f.pts.map(([lon, lat]) => proj(lon, lat));
			if (!sp.some((p) => onScreen(p.x, p.y))) continue;
			const half = (f.lanes * lw) / 2;
			if (detailed) {
				for (let l = 1; l < f.lanes; l++) offsetLine(lanesDash, sp, -half + l * lw);
				offsetLine(edgeYellow, sp, -half + 0.8); // US freeways: yellow on the left edge, white on the right
				offsetLine(edgeWhite, sp, half - 0.8);
			}
			if (!seg) continue;
			const mph = seg.speed as number;
			if (mph < JAM_MPH) {
				offsetLine(jam, sp, -half - 1.5);
				offsetLine(jam, sp, half + 1.5);
			}
			const perLane = Math.max(1, Math.round((density(mph) * f.length) / 1000));
			for (let lane = 0; lane < f.lanes; lane++) {
				const off = (lane - (f.lanes - 1) / 2) * lw;
				const v = mph * 0.447 * (1 + 0.05 * (f.lanes - 1 - lane)); // inside lanes a touch faster
				for (let i = 0; i < perLane; i++) {
					const kind = vehicleKind(jitter(i + 17, lane + f.lanes * 31));
					const s = ((((i + jitter(i, lane) * 0.7) / perLane) * f.length + v * t) % f.length + f.length) % f.length;
					let k = 1;
					while (k < f.cum.length - 1 && f.cum[k] < s) k++;
					const a = sp[k - 1], b = sp[k];
					const frac = (s - f.cum[k - 1]) / (f.cum[k] - f.cum[k - 1] || 1);
					const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
					const ux = dx / len, uy = dy / len;
					const x = a.x + dx * frac - uy * off, y = a.y + dy * frac + ux * off;
					const L = Math.max(kind.length * pxPerM, lw * (kind.length > 6 ? 2.6 : 1.4)), W = lw * 0.62;
					const color = kind.color < 0 ? Math.floor(jitter(i, lane + 7) * 4) : kind.color;
					if (kind.semi && detailed) {
						quad(bodies[color], x + ux * (L / 2 - 1.6 * pxPerM), y + uy * (L / 2 - 1.6 * pxPerM), ux, uy, 3 * pxPerM, W);
						quad(bodies[0], x - ux * 1.6 * pxPerM, y - uy * 1.6 * pxPerM, ux, uy, L - 3.8 * pxPerM, W);
					} else quad(bodies[color], x, y, ux, uy, L, W);
					if (detailed) {
						const gx = x + ux * L * 0.22, gy = y + uy * L * 0.22; // windshield a little behind the nose
						glass.moveTo(gx - uy * W * 0.38, gy + ux * W * 0.38);
						glass.lineTo(gx + uy * W * 0.38, gy - ux * W * 0.38);
					}
				}
			}
		}
		ctx.lineCap = 'butt';
		if (detailed) {
			ctx.lineWidth = 0.8;
			ctx.strokeStyle = INK.white;
			ctx.setLineDash([3 * pxPerM, 9 * pxPerM]); // real skip lines: 3 m paint, 9 m gap
			ctx.stroke(lanesDash);
			ctx.setLineDash([]);
			ctx.stroke(edgeWhite);
			ctx.strokeStyle = INK.yellow;
			ctx.stroke(edgeYellow);
		}
		ctx.lineWidth = 2;
		ctx.strokeStyle = INK.red;
		ctx.stroke(jam);
		ctx.lineWidth = 0.7;
		ctx.strokeStyle = INK.navy;
		bodies.forEach((b, i) => {
			ctx.fillStyle = VEHICLE_COLORS[i];
			ctx.fill(b);
			if (detailed) ctx.stroke(b); // outlines on tiny cars would ink the whole road navy
		});
		if (detailed) {
			ctx.lineWidth = Math.max(lw * 0.18, 0.8);
			ctx.stroke(glass);
		}

		// Station names and freeway shields, in the card's own lettering.
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		if (z >= 13) {
			ctx.font = '600 12px Archivo, sans-serif';
			const placed: [number, number, number][] = [];
			for (const st of stations) {
				const p = proj(st.geometry.coordinates[0], st.geometry.coordinates[1]);
				if (!onScreen(p.x, p.y)) continue;
				// Skip a name that would print over one already placed.
				const tw = ctx.measureText(st.properties.name).width + 14;
				if (placed.some(([x, y, pw]) => Math.abs(y - p.y) < 15 && p.x < x + pw && x < p.x + tw)) continue;
				placed.push([p.x, p.y, tw]);
				ctx.fillStyle = INK.white;
				ctx.strokeStyle = INK.navy;
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
				ctx.fill();
				ctx.stroke();
				ctx.lineWidth = 3;
				ctx.strokeStyle = INK.ground;
				ctx.strokeText(st.properties.name, p.x + 9, p.y);
				ctx.fillStyle = INK.navy;
				ctx.fillText(st.properties.name, p.x + 9, p.y);
			}
		}
		ctx.textAlign = 'center';
		ctx.font = '800 11px Archivo, sans-serif';
		for (const { num, at } of shields) {
			if (!at) continue;
			const p = proj(at[0], at[1]);
			ctx.fillStyle = INK.navy;
			ctx.beginPath();
			ctx.moveTo(p.x - 13, p.y - 11);
			ctx.lineTo(p.x + 13, p.y - 11);
			ctx.quadraticCurveTo(p.x + 14, p.y + 4, p.x, p.y + 13);
			ctx.quadraticCurveTo(p.x - 14, p.y + 4, p.x - 13, p.y - 11);
			ctx.fill();
			ctx.fillStyle = INK.white;
			ctx.fillText(num, p.x, p.y);
		}

		// Trains: Metro reports every 15 to 30 s, so each train glides from its previous report to its
		// latest over the measured interval (one report behind), snapped onto the track the whole way.
		for (const [id, tr] of Object.entries(state.trains ?? {})) {
			let g = trainShown.get(id);
			if (!g) trainShown.set(id, (g = { from: [tr.lon, tr.lat], to: [tr.lon, tr.lat], at: now, every: 20_000 }));
			else if (g.to[0] !== tr.lon || g.to[1] !== tr.lat) {
				const k = Math.min((now - g.at) / g.every, 1);
				g.from = [g.from[0] + (g.to[0] - g.from[0]) * k, g.from[1] + (g.to[1] - g.from[1]) * k]; // start from where it is drawn
				g.every = Math.min(Math.max(g.every * 0.7 + (now - g.at) * 0.3, 8_000), 45_000);
				g.to = [tr.lon, tr.lat];
				g.at = now;
			}
			const k = Math.min((now - g.at) / g.every, 1);
			const snap = onTrack(g.from[0] + (g.to[0] - g.from[0]) * k, g.from[1] + (g.to[1] - g.from[1]) * k);
			const p = proj(snap.lon, snap.lat);
			if (!onScreen(p.x, p.y)) continue;
			const trackBearing = snap.bearing;
			const carL = Math.max(27 * pxPerM * Math.min(ex, 3), 7), carW = Math.max(2.65 * pxPerM * Math.min(ex, 3), 3.5);
			ctx.save();
			ctx.translate(p.x, p.y);
			ctx.rotate(trackBearing - bearing);
			for (let c = 0; c < tr.cars; c++) {
				const y = (c - tr.cars / 2) * (carL + 1.5);
				ctx.fillStyle = selected?.id === id ? INK.red : INK.yellow;
				ctx.fillRect(-carW / 2 + 0.8, y + 0.6, carW, carL);
				ctx.strokeStyle = INK.navy;
				ctx.lineWidth = 1.2;
				ctx.strokeRect(-carW / 2, y, carW, carL);
			}
			ctx.restore();
			if (z >= 12.5) badge(p.x - carW - 10, p.y + 10, tr.line);
			hits.push({ hit: { kind: 'trains', id }, x: p.x, y: p.y });
		}

		// Traffic cameras: a small navy camera pictogram.
		for (const [id, c] of Object.entries(state.cameras ?? {})) {
			const p = proj(c.lon, c.lat);
			if (!onScreen(p.x, p.y)) continue;
			const on = selected?.id === id;
			ctx.fillStyle = on ? INK.red : INK.navy;
			ctx.beginPath();
			ctx.roundRect(p.x - 7, p.y - 5, 14, 10, 2);
			ctx.fill();
			ctx.fillStyle = INK.white;
			ctx.beginPath();
			ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
			ctx.fill();
			hits.push({ hit: { kind: 'cameras', id }, x: p.x, y: p.y });
		}

		// Airfield vehicles: small white tiles.
		for (const v of Object.values(state.vehicles ?? {})) {
			const p = proj(v.lon, v.lat);
			if (!onScreen(p.x, p.y)) continue;
			const sz = Math.max(5 * pxPerM, 3);
			ctx.fillStyle = INK.white;
			ctx.strokeStyle = INK.navy;
			ctx.lineWidth = 1;
			ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
			ctx.strokeRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
		}

		// Aircraft: shadow on the ground, the plane lifted by its altitude, lowest drawn first.
		const planes = Object.entries(state.aircraft ?? {}).sort(([, a], [, b]) => (a.alt ?? 0) - (b.alt ?? 0));
		for (const [id, a] of planes) {
			const dt = Math.min(Math.max((Date.now() - a.t) / 1000, 0), 10); // a.t is wall-clock, unlike the frame time
			const target = ((a.heading ?? 0) * Math.PI) / 180;
			const m = dt * (a.speed ?? 0) * 0.5144;
			const tLon = a.lon + (m * Math.sin(target)) / M_LON, tLat = a.lat + (m * Math.cos(target)) / M_LAT;
			// Close most of the gap to the predicted position each second, so a new report bends the
			// path instead of jumping it. A gap over 1 km (first sight, data gap) snaps.
			let d = planeShown.get(id);
			const gap = d ? Math.hypot((tLon - d.lon) * M_LON, (tLat - d.lat) * M_LAT) : Infinity;
			if (!d || gap > 1000) planeShown.set(id, (d = { lon: tLon, lat: tLat, hdg: target, alt: a.alt ?? 0, at: now }));
			const f = 1 - Math.exp(-(now - d.at) / 700);
			d.lon += (tLon - d.lon) * f;
			d.lat += (tLat - d.lat) * f;
			d.hdg += (((target - d.hdg + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * f;
			d.alt += ((a.alt ?? 0) - d.alt) * f;
			d.at = now;
			const hdg = d.hdg;
			const ground = proj(d.lon, d.lat);
			const lift = a.onGround ? 0 : Math.min(d.alt * 0.3048 * pxPerM * Math.sin(pitch), 140);
			const x = ground.x, y = ground.y - lift;
			if (!onScreen(x, y, 120)) continue;
			const spec = specFor(a.type, a.category);
			const path = silhouette(spec);
			const k = pxPerM * ex;
			const rot = hdg - bearing;
			if (lift > 1) {
				ctx.save();
				ctx.translate(ground.x, ground.y);
				ctx.rotate(rot);
				ctx.scale(k, k);
				ctx.fillStyle = 'rgba(31,42,68,0.16)';
				ctx.fill(path);
				ctx.restore();
			}
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(rot);
			ctx.translate(0.9, 0.7); // print slightly off register
			ctx.scale(k, k);
			ctx.fillStyle = selected?.id === id ? INK.red : INK.white;
			ctx.fill(path);
			ctx.scale(1 / k, 1 / k);
			ctx.translate(-0.9, -0.7);
			ctx.scale(k, k);
			ctx.strokeStyle = INK.navy;
			ctx.lineWidth = 1.1 / k;
			ctx.lineJoin = 'round';
			ctx.stroke(path);
			ctx.restore();
			const n = arrivals.get(id);
			if (n) badge(x + (spec.span * k) / 2 + 10, y - 10, String(n));
			hits.push({ hit: { kind: 'aircraft', id }, x, y });
		}
	}

	// Circled navy numeral or line letter, the card's numbering device.
	function badge(x: number, y: number, text: string) {
		ctx.fillStyle = INK.navy;
		ctx.beginPath();
		ctx.arc(x, y, 8, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = INK.white;
		ctx.font = '800 10px Archivo, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(text, x, y + 0.5);
	}

	// Nearest drawn plane or train to a click, within reach of a finger.
	function pick(x: number, y: number): Hit | null {
		let best: Hit | null = null, bestD = 24;
		for (const h of hits) {
			const d = Math.hypot(h.x - x, h.y - y);
			if (d < bestD) [best, bestD] = [h.hit, d];
		}
		return best;
	}

	return { draw, pick };
}

// Aircraft lined up to land: airborne, low, descending and near the airport, numbered by distance.
export function arrivalOrder(aircraft: State[string] = {}) {
	const list = Object.entries(aircraft)
		.filter(([, a]) => !a.onGround && (a.alt ?? 99999) < 6000 && (a.vrate ?? 0) < -300)
		.map(([id, a]) => ({ id, d: Math.hypot((a.lon - LAX.lon) * M_LON, (a.lat - LAX.lat) * M_LAT) }))
		.filter((a) => a.d < 40_000)
		.sort((a, b) => a.d - b.d);
	return new Map(list.map((a, i) => [a.id, i + 1]));
}
