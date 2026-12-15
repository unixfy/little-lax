import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gateAt } from '../src/gates.ts';

test('gateAt finds a gate next to a parked aircraft, nothing in open field', () => {
  const g = JSON.parse(readFileSync(new URL('../data/airfield.geojson', import.meta.url), 'utf8')).features.find((f: any) => f.properties.ref === '48A');
  const [lon, lat] = g.geometry.coordinates;
  assert.equal(gateAt(lat + 0.00002, lon), '48A');
  assert.equal(gateAt(33.935, -118.42), undefined);
});
