import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTrain } from '../src/metro.ts';

const msg = (lat: number, id = '1188-1196') => ({ id, route_code: '807', vehicle: { position: { latitude: lat, longitude: -118.3625 }, currentStatus: 'IN_TRANSIT_TO' } });

test('keeps trains near LAX, counts cars from the consist id', () => {
  assert.deepEqual(parseTrain(msg(33.9663)), { id: '1188-1196', lat: 33.9663, lon: -118.3625, line: 'K', cars: 2, status: 'IN_TRANSIT_TO' });
  assert.equal(parseTrain(msg(34.05)), null);
  assert.equal(parseTrain(msg(33.95, '1001-1002-1003'))!.cars, 3);
});
