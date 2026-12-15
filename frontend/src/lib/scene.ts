// Everything that moves is drawn on one canvas over the map, every frame: cars per lane, trains,
// airfield vehicles and aircraft. MapLibre draws the static ground underneath.
import type { Map as MapLibre } from 'maplibre-gl';
import { silhouette, specFor } from './aircraft.ts';
import type { State } from './live.ts';

export const INK = { ground: '#dfe5e8', navy: '#1f2a44', white: '#fbfaf6', yellow: '#f2b705', red: '#d6402b' };
export const LAX = { lon: -118.4081, lat: 33.9425 };
const M_LAT = 111_320;
const M_LON = 92_300; // metres per degree of longitude at LAX
const FREE_FLOW_MPH = 70;
const JAM_MPH = 30; // cars below this print in the hot ink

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

	const trainShown = new Map<string, { lon: number; lat: number; from: [number, number]; to: [number, number]; since: number; bearing: number }>();
	let hits: { hit: Hit; x: number; y: number }[] = [];

	// Bearing of the nearest rail segment, so a train lies along its track.
	function railBearing(lon: number, lat: number) {
		let best = Infinity, bearing = 0;
		for (const r of rails)
			for (let i = 1; i < r.pts.length; i++) {
				const [x0, y0] = r.pts[i - 1], [x1, y1] = r.pts[i];
				const d = Math.hypot(((x0 + x1) / 2 - lon) * M_LON, ((y0 + y1) / 2 - lat) * M_LAT);
				if (d < best) [best, bearing] = [d, Math.atan2((x1 - x0) * M_LON, (y1 - y0) * M_LAT)];
			}
		return bearing;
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
		const ex = Math.min(Math.max(2 ** (16 - z), 1), 8); // aircraft and trains drawn larger when zoomed out
		const pitch = (map.getPitch() * Math.PI) / 180;
		const bearing = (map.getBearing() * Math.PI) / 180;
		const proj = (lon: number, lat: number) => map.project([lon, lat]);
		const onScreen = (x: number, y: number, pad = 60) => x > -pad && y > -pad && x < w + pad && y < h + pad;

		// Cars: every lane of every freeway segment with a live speed.
		const lw = laneWidth(z);
		const carLen = Math.max(4.6 * pxPerM, lw * 1.5);
		const t = now / 1000;
		const cars: { white: number[]; red: number[] } = { white: [], red: [] };
		for (const f of freeways) {
			const seg = state.freewaySegments?.[f.id];
			if (!seg || f.length < 1) continue;
			const sp = f.pts.map(([lon, lat]) => proj(lon, lat));
			if (!sp.some((p) => onScreen(p.x, p.y))) continue;
			const mph = seg.speed as number;
			const perLane = Math.max(1, Math.round((density(mph) * f.length) / 1000));
			const v = mph * 0.447;
			const out = mph < JAM_MPH ? cars.red : cars.white;
			for (let lane = 0; lane < f.lanes; lane++) {
				const off = (lane - (f.lanes - 1) / 2) * lw;
				for (let i = 0; i < perLane; i++) {
					const s = ((((i + jitter(i, lane) * 0.7) / perLane) * f.length + v * t) % f.length + f.length) % f.length;
					let k = 1;
					while (k < f.cum.length - 1 && f.cum[k] < s) k++;
					const a = sp[k - 1], b = sp[k];
					const frac = (s - f.cum[k - 1]) / (f.cum[k] - f.cum[k - 1] || 1);
					const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
					const ux = dx / len, uy = dy / len;
					const x = a.x + dx * frac - uy * off, y = a.y + dy * frac + ux * off;
					out.push(x - (ux * carLen) / 2, y - (uy * carLen) / 2, x + (ux * carLen) / 2, y + (uy * carLen) / 2);
				}
			}
		}
		ctx.lineCap = 'butt';
		for (const [segs, fill] of [[cars.white, INK.white], [cars.red, INK.red]] as const) {
			if (!segs.length) continue;
			const path = new Path2D();
			for (let i = 0; i < segs.length; i += 4) {
				path.moveTo(segs[i], segs[i + 1]);
				path.lineTo(segs[i + 2], segs[i + 3]);
			}
			ctx.strokeStyle = INK.navy;
			ctx.lineWidth = lw * 0.62 + 1;
			ctx.stroke(path);
			ctx.strokeStyle = fill;
			ctx.lineWidth = lw * 0.62;
			ctx.stroke(path);
		}

		// Station names and freeway shields, in the card's own lettering.
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		if (z >= 13) {
			ctx.font = '600 12px Archivo, sans-serif';
			for (const st of stations) {
				const p = proj(st.geometry.coordinates[0], st.geometry.coordinates[1]);
				if (!onScreen(p.x, p.y)) continue;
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

		// Trains: one linked rectangle per car, laid along the track, eased between reports.
		for (const [id, tr] of Object.entries(state.trains ?? {})) {
			let shown = trainShown.get(id);
			if (!shown || shown.lon !== tr.lon || shown.lat !== tr.lat) {
				const from: [number, number] = shown ? [...shown.to] : [tr.lon, tr.lat];
				shown = { lon: tr.lon, lat: tr.lat, from, to: [tr.lon, tr.lat], since: now, bearing: railBearing(tr.lon, tr.lat) };
				trainShown.set(id, shown);
			}
			const k = Math.min((now - shown.since) / 3000, 1);
			const e = 1 - (1 - k) ** 3;
			const p = proj(shown.from[0] + (shown.to[0] - shown.from[0]) * e, shown.from[1] + (shown.to[1] - shown.from[1]) * e);
			if (!onScreen(p.x, p.y)) continue;
			const carL = Math.max(27 * pxPerM * Math.min(ex, 3), 7), carW = Math.max(2.65 * pxPerM * Math.min(ex, 3), 3.5);
			ctx.save();
			ctx.translate(p.x, p.y);
			ctx.rotate(shown.bearing - bearing);
			for (let c = 0; c < tr.cars; c++) {
				const y = (c - tr.cars / 2) * (carL + 1.5);
				ctx.fillStyle = selected?.id === id ? INK.red : INK.yellow;
				ctx.fillRect(-carW / 2 + 0.8, y + 0.6, carW, carL);
				ctx.strokeStyle = INK.navy;
				ctx.lineWidth = 1.2;
				ctx.strokeRect(-carW / 2, y, carW, carL);
			}
			ctx.restore();
			if (z >= 12.5) badge(p.x + carW + 9, p.y - 9, tr.line);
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
			const hdg = ((a.heading ?? 0) * Math.PI) / 180;
			const m = dt * (a.speed ?? 0) * 0.5144;
			const ground = proj(a.lon + (m * Math.sin(hdg)) / M_LON, a.lat + (m * Math.cos(hdg)) / M_LAT);
			const lift = a.onGround ? 0 : Math.min((a.alt ?? 0) * 0.3048 * pxPerM * Math.sin(pitch), 140);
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
