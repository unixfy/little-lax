import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runways, runwayPaint, inside, parkedCars, rooftops, trees } from '../src/lib/detail.ts';

const geo = (n: string) => JSON.parse(readFileSync(new URL(`../../backend/data/${n}.geojson`, import.meta.url), 'utf8')).features;

test('runway ends are named for the heading you land on', () => {
	const list = runways(geo('airfield'));
	assert.equal(list.length, 4);
	const r = list.find((x) => x.names[0] === '06L')!;
	assert.ok(r.ends[0][0] < r.ends[1][0], '06L threshold is the west end');
	const len = Math.hypot(r.ends[1][0] - r.ends[0][0], r.ends[1][1] - r.ends[0][1]);
	assert.ok(len > 2500 && len < 3000, `06L/24R is about 2720 m, got ${len}`);
	assert.ok(runwayPaint(list).length > 400);
});

test('inside handles a square', () => {
	const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
	assert.ok(inside([5, 5], sq));
	assert.ok(!inside([15, 5], sq));
});

test('generated detail is deterministic and bounded', () => {
	const land = geo('land');
	const a = parkedCars(land), b = parkedCars(land);
	assert.deepEqual(a.slice(0, 5), b.slice(0, 5));
	assert.ok(a.length > 1000 && a.length < 80_000, `${a.length} cars`);
	assert.ok(trees(land, geo('roads')).every((f) => f.properties.top > f.properties.base));
	assert.ok(rooftops(geo('buildings')).every((f) => f.properties.top > f.properties.base));
});

test('overpasses are lifted and their approaches ramp down to the ground', async () => {
	const { freewayProfiles } = await import('../src/lib/detail.ts');
	const roads = geo('roads');
	const prof = freewayProfiles(roads);
	const bridge = roads.find((f: any) => f.properties.bridge && String(f.properties.highway).startsWith('motorway'));
	assert.ok(prof.get(bridge.properties.id)!.h[0] >= 6.5);
	const ramped = [...prof.values()].filter((p) => p.h[0] !== p.h.at(-1));
	assert.ok(ramped.length > 10, 'some ground ways climb');
	for (const p of prof.values()) for (let i = 1; i < p.h.length; i++) assert.ok(Math.abs(p.h[i] - p.h[i - 1]) < 13.5, 'no cliff steeper than one step between levels');
});

test('airfield extras land where they should', async () => {
	const { gates, holdShorts, ocean } = await import('../src/lib/detail.ts');
	const air = geo('airfield');
	const g = gates(air, geo('buildings'));
	assert.ok(g.bridges.length > 50, `${g.bridges.length} bridge parts`);
	assert.ok(holdShorts(runways(air), air).length > 40);
	const sea = ocean(geo('land'))[0];
	assert.ok(sea && inside([-10_000, 0], sea.geometry.coordinates[0].map(([lon, lat]: number[]) => [(lon + 118.4081) * 92_300, (lat - 33.9425) * 111_320])), 'open water west of LAX');
	assert.ok(!inside([0, 0], sea.geometry.coordinates[0].map(([lon, lat]: number[]) => [(lon + 118.4081) * 92_300, (lat - 33.9425) * 111_320])), 'LAX is dry');
});
