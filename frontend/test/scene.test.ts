import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laneWidth, LANE_STOPS, density, arrivalOrder } from '../src/lib/scene.ts';
import { specFor } from '../src/lib/aircraft.ts';

test('lane width hits every stop and grows with zoom', () => {
	for (const [z, w] of LANE_STOPS) assert.ok(Math.abs(laneWidth(z) - w) < 1e-9, `z${z}`);
	assert.ok(laneWidth(16.5) > laneWidth(16) && laneWidth(16.5) < laneWidth(17));
});

test('more cars per lane as traffic slows', () => {
	assert.equal(density(70), 6);
	assert.ok(density(15) > density(40) && density(40) > density(65));
	assert.ok(Math.abs(density(0) - 110) < 1e-9);
});

test('arrivals: low, descending, near LAX, numbered closest first', () => {
	const order = arrivalOrder({
		far: { lat: 33.95, lon: -118.2, alt: 4000, vrate: -800, onGround: false, t: 0 },
		near: { lat: 33.945, lon: -118.33, alt: 1500, vrate: -700, onGround: false, t: 0 },
		climbing: { lat: 33.94, lon: -118.43, alt: 1500, vrate: 1500, onGround: false, t: 0 },
		parked: { lat: 33.94, lon: -118.40, alt: 0, onGround: true, t: 0 },
	});
	assert.deepEqual([...order], [['near', 1], ['far', 2]]);
});

test('unknown types fall back by category, helicopters by H prefix', () => {
	assert.equal(specFor('B77W').name, 'Boeing 777-300ER');
	assert.equal(specFor('ZZZZ', 'A1').engines, 'prop1');
	assert.equal(specFor('H60').engines, 'heli');
	assert.equal(specFor().name, 'Airliner');
});
