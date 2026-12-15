// Static close-up detail built once from the OSM extract: runway paint, trees, parked cars and
// rooftop plant. Everything is plain GeoJSON so MapLibre draws it in perspective for free.
import { LAX } from './scene.ts';

const M_LAT = 111_320;
const M_LON = 92_300;
type Pt = [number, number]; // metres east, north of LAX
type Feature = { properties: Record<string, any>; geometry: { type: string; coordinates: any } };
type Out = { type: 'Feature'; properties: Record<string, any>; geometry: { type: string; coordinates: any } };

const toM = ([lon, lat]: number[]): Pt => [(lon - LAX.lon) * M_LON, (lat - LAX.lat) * M_LAT];
const toLL = ([x, y]: Pt): Pt => [+(LAX.lon + x / M_LON).toFixed(7), +(LAX.lat + y / M_LAT).toFixed(7)];

// Deterministic noise so the scene looks the same on every load.
function rng(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function inside([x, y]: Pt, ring: Pt[]) {
	let hit = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i], [xj, yj] = ring[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
	}
	return hit;
}

// A rectangle centred at c, `along` metres in direction u, `across` metres perpendicular.
function rect(c: Pt, u: Pt, along: number, across: number): Pt[] {
	const [ax, ay] = [(u[0] * along) / 2, (u[1] * along) / 2];
	const [bx, by] = [(-u[1] * across) / 2, (u[0] * across) / 2];
	return [[c[0] + ax + bx, c[1] + ay + by], [c[0] + ax - bx, c[1] + ay - by], [c[0] - ax - bx, c[1] - ay - by], [c[0] - ax + bx, c[1] - ay + by], [c[0] + ax + bx, c[1] + ay + by]];
}
const poly = (ring: Pt[], properties: Record<string, any> = {}): Out => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring.map(toLL)] } });
const area = (ring: Pt[]) => Math.abs(ring.reduce((s, [x, y], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return s + x * y2 - x2 * y; }, 0)) / 2;

const unit = (a: Pt, b: Pt): Pt => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

// Direction of a polygon's longest side: lots and roofs are laid out along it.
function mainAxis(ring: Pt[]): Pt {
	let u: Pt = [1, 0], best = 0;
	for (let i = 1; i < ring.length; i++) {
		const d = Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
		if (d > best) [best, u] = [d, [(ring[i][0] - ring[i - 1][0]) / d, (ring[i][1] - ring[i - 1][1]) / d]];
	}
	return u;
}

// Runways: OSM splits some into pieces, so each ref is joined end to end along its axis.
export type Runway = { ends: [Pt, Pt]; names: [string, string] };
export function runways(airfield: Feature[]): Runway[] {
	const byRef = new Map<string, Pt[][]>();
	for (const f of airfield) if (f.properties.aeroway === 'runway' && f.properties.ref) byRef.set(f.properties.ref, [...(byRef.get(f.properties.ref) ?? []), f.geometry.coordinates.map(toM)]);
	return [...byRef].map(([ref, parts]) => {
		const longest = parts.sort((a, b) => b.length - a.length)[0];
		const [a, b] = [longest[0], longest.at(-1)!];
		const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
		const s = parts.flat().map((p) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]);
		const lo = Math.min(...s), hi = Math.max(...s);
		const end = (k: number): Pt => [a[0] + u[0] * k, a[1] + u[1] * k];
		const [first, second] = ref.split('/') as [string, string];
		// "06L" is painted at the end you land from when flying heading 060.
		const h = (parseInt(first) * 10 * Math.PI) / 180;
		const firstAtLo = u[0] * Math.sin(h) + u[1] * Math.cos(h) > 0;
		return { ends: firstAtLo ? [end(lo), end(hi)] : [end(hi), end(lo)], names: [first, second] };
	});
}

// FAA paint for a 46 m precision runway: threshold bars, aiming points, touchdown zone bars,
// centreline dashes and side stripes. Measurements from FAA AC 150/5340-1M.
export function runwayPaint(list: Runway[]): Out[] {
	const out: Out[] = [];
	for (const { ends } of list) {
		const [a, b] = ends;
		const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
		const at = (s: number, lat: number): Pt => [a[0] + u[0] * s - u[1] * lat, a[1] + u[1] * s + u[0] * lat];
		for (const side of [-1, 1]) out.push(poly(rect(at(len / 2, side * 21.5), u, len, 0.9))); // side stripes
		for (let s = 120; s < len - 120; s += 60) out.push(poly(rect(at(s + 18, 0), u, 36, 0.9))); // centreline
		for (const [from, dir] of [[0, 1], [len, -1]] as const) {
			const along = (d: number) => from + dir * d;
			for (let i = 0; i < 6; i++) for (const side of [-1, 1]) out.push(poly(rect(at(along(29), side * (4.3 + i * 3.45)), u, 46, 1.75))); // threshold piano keys
			for (const side of [-1, 1]) out.push(poly(rect(at(along(311 + 23), side * 11), u, 46, 9))); // aiming points
			for (const [d, n] of [[150, 3], [450, 2], [600, 2], [750, 1], [900, 1]])
				for (let i = 0; i < n; i++) for (const side of [-1, 1]) out.push(poly(rect(at(along(d + 11), side * (6 + i * 3.4)), u, 22.5, 1.8))); // touchdown zone
		}
	}
	return out;
}

// Trees: every OSM-mapped tree, plus parks filled and residential streets lined (LA's
// street trees are mostly unmapped). Each point carries a size and a palm flag.
export function trees(land: Feature[], roads: Feature[]): Out[] {
	const r = rng(7);
	const pts: { p: Pt; size: number; palm: boolean }[] = [];
	for (const f of land) if (f.geometry.type === 'Point') pts.push({ p: toM(f.geometry.coordinates), size: 4 + r() * 4, palm: r() < 0.3 });
	for (const f of land) {
		const kind = f.properties.leisure ?? f.properties.landuse;
		if (f.geometry.type !== 'Polygon' || !['park', 'golf_course', 'recreation_ground'].includes(kind)) continue;
		const ring: Pt[] = f.geometry.coordinates[0].map(toM);
		const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
		const n = Math.min(Math.round(area(ring) / (kind === 'golf_course' ? 1500 : 300)), 400);
		for (let i = 0, tries = 0; i < n && tries < n * 5; tries++) {
			const p: Pt = [Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), Math.min(...ys) + r() * (Math.max(...ys) - Math.min(...ys))];
			if (inside(p, ring)) (pts.push({ p, size: 4 + r() * 5, palm: false }), i++);
		}
	}
	for (const f of roads) {
		if (f.properties.highway !== 'residential' || f.geometry.type !== 'LineString') continue;
		const line: Pt[] = f.geometry.coordinates.map(toM);
		const palm = r() < 0.35; // a street is usually planted with one kind
		for (let i = 1; i < line.length; i++) {
			const [a, b] = [line[i - 1], line[i]];
			const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
			for (let s = r() * 14; s < len; s += 12 + r() * 10)
				for (const side of [-1, 1]) {
					if (r() < 0.25) continue;
					const k = s / len;
					pts.push({ p: [a[0] + (b[0] - a[0]) * k - ((b[1] - a[1]) / len) * side * 8, a[1] + (b[1] - a[1]) * k + ((b[0] - a[0]) / len) * side * 8], size: palm ? 3 : 3 + r() * 3, palm });
				}
		}
	}
	// Lollipops: a trunk and a crown lifted off the ground; palms are a tall trunk and a small head.
	const ring = (c: Pt, r: number, n = 7): Pt[] => [...Array(n + 1)].map((_, i) => [c[0] + r * Math.cos((i * 2 * Math.PI) / n), c[1] + r * Math.sin((i * 2 * Math.PI) / n)]);
	return pts.flatMap(({ p, size, palm }) => [
		poly(rect(p, [1, 0], 0.7, 0.7), { kind: 'trunk', base: 0, top: palm ? 9 : 3 }),
		palm ? poly(ring(p, 2.4), { kind: 'palm', base: 8.2, top: 10 }) : poly(ring(p, size * 0.6), { kind: 'crown', base: 2.2, top: 2.2 + size * 0.9 })
	]);
}

// Roof tones for buildings, picked by position so the same house keeps its colour.
const ROOFS = ['#fbfaf6', '#f2f2ee', '#e8ebec']; // card stock only: whites and one pale gray
export function tintBuildings(buildings: Feature[]) {
	for (const f of buildings) {
		const [x, y] = f.geometry.coordinates[0]?.[0] ?? [0, 0];
		f.properties.tint = ROOFS[Math.abs(Math.floor(x * 1e5) * 31 + Math.floor(y * 1e5)) % ROOFS.length];
	}
}

// Parked cars in surface lots: stalls in double rows along the lot's longest side, about 75% full.
export const CAR_COLORS = ['#fbfaf6', '#fbfaf6', '#c3c9cf', '#7d8796', '#1f2a44']; // red and yellow stay reserved for jams and trains
export function parkedCars(land: Feature[]): Out[] {
	const r = rng(11);
	const out: Out[] = [];
	for (const f of land) {
		if (f.properties.amenity !== 'parking' || f.properties.parking === 'multi-storey' || f.geometry.type !== 'Polygon') continue;
		const ring: Pt[] = f.geometry.coordinates[0].map(toM);
		const u = mainAxis(ring);
		const v: Pt = [-u[1], u[0]];
		const along = ring.map((p) => p[0] * u[0] + p[1] * u[1]), across = ring.map((p) => p[0] * v[0] + p[1] * v[1]);
		// Rows: 5.5 m stall, 5.5 m stall, 7 m aisle. Stalls 2.7 m wide.
		for (let c = Math.min(...across) + 3; c < Math.max(...across); c += 18)
			for (const row of [0, 5.5])
				for (let s = Math.min(...along) + 2; s < Math.max(...along); s += 2.7) {
					const p: Pt = [u[0] * s + v[0] * (c + row), u[1] * s + v[1] * (c + row)];
					if (r() > 0.75 || !inside(p, ring) || !inside([p[0] + v[0] * 3, p[1] + v[1] * 3], ring) || !inside([p[0] - v[0] * 3, p[1] - v[1] * 3], ring)) continue;
					const long = r() < 0.15 ? 5.6 : 4.6;
					out.push(poly(rect(p, v, long, 1.9), { c: CAR_COLORS[Math.floor(r() * CAR_COLORS.length)], h: long > 5 ? 1.9 : 1.5 }));
				}
	}
	return out;
}

// Rooftop plant (AC units, stair towers) on big flat roofs, sitting at the building's height.
export function rooftops(buildings: Feature[]): Out[] {
	const r = rng(23);
	const out: Out[] = [];
	for (const f of buildings) {
		if (f.geometry.type !== 'Polygon') continue;
		const ring: Pt[] = f.geometry.coordinates[0].map(toM);
		const a = area(ring);
		if (a < 900) continue;
		const base = Number(f.properties.height) || 6;
		const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
		const u = mainAxis(ring);
		for (let i = 0, tries = 0, n = Math.min(Math.round(a / 700), 12); i < n && tries < 60; tries++) {
			const p: Pt = [Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), Math.min(...ys) + r() * (Math.max(...ys) - Math.min(...ys))];
			const big = r() < 0.25;
			const box = rect(p, u, big ? 8 : 3 + r() * 2, big ? 6 : 2 + r() * 2);
			if (!box.every((q) => inside(q, ring))) continue;
			out.push(poly(box, { base, top: base + (big ? 3.2 : 1.4) }));
			i++;
		}
	}
	return out;
}

// Freeways as structures: each motorway way resampled every 20 m with a height per point.
// Bridges sit at their OSM layer (6.5 m a level); the ground ways that meet them climb at a 4%
// grade, followed through connected ways until they reach the ground.
export type Profile = { pts: [number, number][]; h: number[]; under: boolean[] }; // under: a higher deck passes overhead
const GRADE = 0.04, LEVEL = 6.5, STEP = 20;
export function freewayProfiles(roads: Feature[]): Map<string, Profile> {
	const ways = roads.filter((f) => f.geometry.type === 'LineString' && String(f.properties.highway).startsWith('motorway'));
	const out = new Map<string, Omit<Profile, 'under'> & { m: Pt[]; s: number[]; bridge: boolean }>();
	const ends = new Map<string, string[]>();
	const key = (c: number[]) => c.join(',');
	for (const f of ways) {
		const src: Pt[] = f.geometry.coordinates.map(toM);
		const m: Pt[] = [src[0]], s = [0];
		for (let i = 1; i < src.length; i++) {
			const [a, b] = [src[i - 1], src[i]];
			const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
			for (let k = 1; k <= n; k++) {
				const p: Pt = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
				s.push(s.at(-1)! + Math.hypot(p[0] - m.at(-1)![0], p[1] - m.at(-1)![1]));
				m.push(p);
			}
		}
		const bridge = !!f.properties.bridge && f.properties.bridge !== 'no';
		const h = m.map(() => (bridge ? Math.max(Number(f.properties.layer) || 1, 1) * LEVEL : 0));
		out.set(f.properties.id, { pts: m.map(toLL), m, s, h, bridge });
		for (const c of [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)]) ends.set(key(c), [...(ends.get(key(c)) ?? []), f.properties.id]);
	}
	const best = new Map<string, number>();
	const queue: [string, number][] = [];
	for (const f of ways) {
		const p = out.get(f.properties.id)!;
		if (p.bridge) for (const c of [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)]) queue.push([key(c), p.h[0]]);
	}
	const byId = new Map(ways.map((f) => [f.properties.id as string, f]));
	while (queue.length) {
		const [k, H] = queue.pop()!;
		if ((best.get(k) ?? 0) >= H - 0.1) continue;
		best.set(k, H);
		for (const id of ends.get(k) ?? []) {
			const p = out.get(id)!;
			if (p.bridge) continue;
			const c = byId.get(id)!.geometry.coordinates;
			const fromStart = key(c[0]) === k;
			const total = p.s.at(-1)!;
			p.h = p.h.map((h, i) => Math.max(h, H - (fromStart ? p.s[i] : total - p.s[i]) * GRADE));
			const left = H - total * GRADE;
			if (left > 0.1) queue.push([key(fromStart ? c.at(-1)! : c[0]), left]);
		}
	}
	// Mark points with another deck at least 3 m higher within 12 m: traffic there is hidden.
	const grid = new Map<string, { p: Pt; h: number; id: string }[]>();
	const cell = (p: Pt) => `${Math.floor(p[0] / 25)},${Math.floor(p[1] / 25)}`;
	for (const [id, w] of out) w.m.forEach((p, i) => grid.set(cell(p), [...(grid.get(cell(p)) ?? []), { p, h: w.h[i], id }]));
	const covered = (p: Pt, h: number, id: string) => {
		const [cx, cy] = [Math.floor(p[0] / 25), Math.floor(p[1] / 25)];
		for (let dx = -1; dx <= 1; dx++)
			for (let dy = -1; dy <= 1; dy++)
				for (const o of grid.get(`${cx + dx},${cy + dy}`) ?? []) if (o.id !== id && o.h > h + 3 && Math.hypot(o.p[0] - p[0], o.p[1] - p[1]) < 12) return true;
		return false;
	};
	return new Map([...out].map(([id, w]) => [id, { pts: w.pts, h: w.h.map((x) => +x.toFixed(2)), under: w.m.map((p, i) => covered(p, w.h[i], id)) }]));
}

// Concrete decks with barrier walls on both edges, and columns under anything in the air.
export function freewayDecks(roads: Feature[], profiles: Map<string, Profile>, lanes: (p: Record<string, any>) => number): Out[] {
	const out: Out[] = [];
	for (const f of roads) {
		const p = profiles.get(f.properties.id);
		if (!p) continue;
		const m: Pt[] = p.pts.map(toM);
		const half = (lanes(f.properties) * 3.7) / 2 + 2.4;
		// Mitred edge points so neighbouring pieces share edges.
		const side = (off: number) =>
			m.map((q, i) => {
				const [a, b] = [m[Math.max(i - 1, 0)], m[Math.min(i + 1, m.length - 1)]];
				const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
				return [q[0] - ((b[1] - a[1]) / len) * off, q[1] + ((b[0] - a[0]) / len) * off] as Pt;
			});
		const [L, R, Li, Ri] = [side(-half), side(half), side(-half + 0.5), side(half - 0.5)];
		// Paint as thin strips just above the deck, so overpasses hide it like everything else.
		const n = lanes(f.properties), lh = (n * 3.7) / 2;
		const tops = m.map((_, i) => (p.h[i] ?? 0) + 0.3);
		const paint = (kind: string, a: Pt, b: Pt, top: number) =>
			out.push({ type: 'Feature', properties: { kind, base: +(top + 0.02).toFixed(2), top: +(top + 0.08).toFixed(2) }, geometry: { type: 'Polygon', coordinates: [[...rect([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], unit(a, b), Math.hypot(b[0] - a[0], b[1] - a[1]), 0.18)].map(toLL)] } });
		if (n > 1) {
			const [Y, W] = [side(-lh + 0.3), side(lh - 0.3)]; // Caltrans: yellow on the median edge, white on the right
			for (let i = 1; i < m.length; i++) {
				paint('yellow', Y[i - 1], Y[i], tops[i]);
				paint('paint', W[i - 1], W[i], tops[i]);
			}
			for (let l = 1; l < n; l++) {
				const lane = side(-lh + l * 3.7);
				for (let i = 1; i < m.length; i++) {
					const len = Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]);
					for (let d = 0; d + 3 <= len; d += 12) { // skip lines: 3 m paint, 9 m gap
						const k0 = d / len, k1 = (d + 3) / len;
						const at = (k: number): Pt => [lane[i - 1][0] + (lane[i][0] - lane[i - 1][0]) * k, lane[i - 1][1] + (lane[i][1] - lane[i - 1][1]) * k];
						paint('paint', at(k0), at(k1), tops[i]);
					}
				}
			}
		}
		for (let i = 1; i < m.length; i++) {
			const top = (p.h[i - 1] + p.h[i]) / 2 + 0.3;
			const base = top > 2 ? top - 1.4 : 0;
			const piece = (a: Pt[], b: Pt[], kind: string, t: number) =>
				out.push({ type: 'Feature', properties: { kind, base: +base.toFixed(2), top: +t.toFixed(2) }, geometry: { type: 'Polygon', coordinates: [[a[i - 1], a[i], b[i], b[i - 1], a[i - 1]].map(toLL)] } });
			piece(L, R, 'deck', top);
			piece(L, Li, 'wall', top + 0.9);
			piece(Ri, R, 'wall', top + 0.9);
			if (base > 0 && i % 2 === 0)
				out.push({ type: 'Feature', properties: { kind: 'column', base: 0, top: +base.toFixed(2) }, geometry: { type: 'Polygon', coordinates: [rect(m[i], [1, 0], 2.2, 2.2).map(toLL)] } });
		}
	}
	return out;
}

// The Pacific: the OSM coastline (north to south, sea to the west) closed off past the map's west edge.
export function ocean(land: Feature[]): Out[] {
	const coast: number[][] = land.filter((f) => f.properties.natural === 'coastline').flatMap((f) => f.geometry.coordinates);
	if (coast.length < 2) return [];
	coast.sort((a, b) => b[1] - a[1]);
	const [n, s] = [coast[0], coast.at(-1)!];
	const ring = [[-118.6, n[1]], ...coast, [s[0] + 0.03, 33.84], [-118.6, 33.84], [-118.6, n[1]]];
	return [{ type: 'Feature', properties: { natural: 'water' }, geometry: { type: 'Polygon', coordinates: [ring] } }];
}

// Nearest point on any edge of the given rings.
function nearestEdge(p: Pt, rings: Pt[][]) {
	let best = { d: Infinity, q: p, n: [1, 0] as Pt, ring: rings[0] };
	for (const ring of rings)
		for (let i = 1; i < ring.length; i++) {
			const [a, b] = [ring[i - 1], ring[i]];
			const ab: Pt = [b[0] - a[0], b[1] - a[1]];
			const u = Math.min(Math.max(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (ab[0] ** 2 + ab[1] ** 2 || 1), 0), 1);
			const q: Pt = [a[0] + ab[0] * u, a[1] + ab[1] * u];
			const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
			const l = Math.hypot(ab[0], ab[1]) || 1;
			if (d < best.d) best = { d, q, n: [-ab[1] / l, ab[0] / l], ring };
		}
	return best;
}

// Gates: a jet bridge from the terminal wall out to the stand, and a yellow lead-in line the
// aircraft follows nose-in. OSM puts LAX's gate nodes on the terminal wall.
export function gates(airfield: Feature[], buildings: Feature[]) {
	// LAX's terminals are untagged in OSM, so the wall is whichever building is nearest the gate.
	const gp = airfield.filter((f) => f.properties.aeroway === 'gate').map((f) => toM(f.geometry.coordinates));
	const [x0, x1, y0, y1] = [Math.min(...gp.map((p) => p[0])) - 100, Math.max(...gp.map((p) => p[0])) + 100, Math.min(...gp.map((p) => p[1])) - 100, Math.max(...gp.map((p) => p[1])) + 100];
	const walls: Pt[][] = buildings
		.filter((f) => f.geometry.type === 'Polygon')
		.map((f) => f.geometry.coordinates[0].map(toM) as Pt[])
		.filter((r) => r.some(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1));
	const bridges: Out[] = [], leadIns: Out[] = [];
	for (const f of airfield) {
		if (f.properties.aeroway !== 'gate' || f.geometry.type !== 'Point') continue;
		const g = toM(f.geometry.coordinates);
		const { d, q, n, ring } = nearestEdge(g, walls);
		if (d > 12) continue;
		const u: Pt = inside([q[0] + n[0] * 2, q[1] + n[1] * 2], ring) ? [-n[0], -n[1]] : n; // point away from the building
		const reach = 24;
		bridges.push(poly(rect([q[0] + (u[0] * reach) / 2, q[1] + (u[1] * reach) / 2], u, reach, 3), { base: 3, top: 5.6 }));
		bridges.push(poly(rect([q[0] + u[0] * reach, q[1] + u[1] * reach], u, 4.5, 4.5), { base: 0, top: 5.8 })); // cab and its wheel leg
		leadIns.push(poly(rect([q[0] + u[0] * (reach + 25), q[1] + u[1] * (reach + 25)], u, 50, 0.45))); // one stand deep
		leadIns.push(poly(rect([q[0] + u[0] * (reach + 6), q[1] + u[1] * (reach + 6)], u, 0.6, 6))); // stop bar at the nose
	}
	return { bridges, leadIns };
}

// Hold-short bars: four yellow bars across each taxiway 76 m from the runway centreline,
// on every side the taxiway actually comes from.
export function holdShorts(list: Runway[], airfield: Feature[]): Out[] {
	const out: Out[] = [];
	const taxi: Pt[][] = airfield.filter((f) => f.properties.aeroway === 'taxiway' && f.geometry.type === 'LineString').map((f) => f.geometry.coordinates.map(toM));
	for (const { ends: [a, b] } of list) {
		const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const r: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
		const side = (p: Pt) => (p[0] - a[0]) * -r[1] + (p[1] - a[1]) * r[0]; // metres left of the centreline
		const along = (p: Pt) => (p[0] - a[0]) * r[0] + (p[1] - a[1]) * r[1];
		for (const t of taxi)
			for (let i = 1; i < t.length; i++) {
				const [p, q] = [t[i - 1], t[i]];
				const [sp, sq] = [side(p), side(q)];
				if (sp * sq > 0 || sp === sq) continue;
				const k = sp / (sp - sq);
				const x: Pt = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
				if (along(x) < 0 || along(x) > len) continue;
				const seg = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
				const u: Pt = [(q[0] - p[0]) / seg, (q[1] - p[1]) / seg];
				for (const dir of [-1, 1]) {
					if (!t.some((v) => side(v) * dir * Math.sign(sq - sp) > 80)) continue; // taxiway doesn't reach the hold line on this side
					const sin = Math.abs(u[0] * -r[1] + u[1] * r[0]);
					if (sin < 0.5) continue; // a glancing taxiway would smear its bar along the runway
					for (let j = 0; j < 4; j++) {
						const s = (76 + j * 0.9) / sin;
						out.push(poly(rect([x[0] + u[0] * s * dir, x[1] + u[1] * s * dir], r, Math.min(23 / sin, 30), 0.3))); // parallel to the runway, across the taxiway only
					}
				}
			}
	}
	return out;
}

// Navy parapet keylines round bigger roofs: a thin strip inside each wall, just proud of the roof.
// shortcut: houses under 600 m2 get none, since all 39k footprints would add ~250k shapes; revisit with vector tiles.
export function parapets(buildings: Feature[]): Out[] {
	const out: Out[] = [];
	for (const f of buildings) {
		if (f.geometry.type !== 'Polygon') continue;
		const ring: Pt[] = f.geometry.coordinates[0].map(toM);
		const a = area(ring);
		if (a < 600) continue;
		const top = Number(f.properties.height) || 6;
		const signed = ring.reduce((s, [x, y], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return s + x * y2 - x2 * y; }, 0);
		const inward = signed > 0 ? 1 : -1; // counter-clockwise rings have their inside to the left
		for (let i = 1; i < ring.length; i++) {
			const u = unit(ring[i - 1], ring[i]);
			const nx = -u[1] * 0.2 * inward, ny = u[0] * 0.2 * inward; // about a pixel close up, so it reads as line work, not a highlight
			const [p, q] = [ring[i - 1], ring[i]];
			out.push(poly([p, q, [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny], p], { base: +(top - 0.3).toFixed(2), top: +(top + 0.4).toFixed(2) }));
		}
	}
	return out;
}
