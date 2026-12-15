import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zone5ToLatLon, parseWebinit, parseWebupdate, segmentSpeeds, parseCameras } from '../src/caltrans.ts';

test('State Plane zone 5 converts near the published lat/lon', () => {
  // webinit: VDS 716402 SEPULVEDA / SELBY 105 W 0.60 6442.67 1797.72 -118.39 33.93
  const [lat, lon] = zone5ToLatLon(6442.67, 1797.72);
  assert.ok(Math.abs(lat - 33.93) < 0.006, `lat ${lat}`);
  assert.ok(Math.abs(lon + 118.39) < 0.006, `lon ${lon}`);
});

test('parses stations, speeds, and maps them to segments', () => {
  const stations = parseWebinit(
    [
      'VDS      716402 SEPULVEDA / SELBY           105 W         0.60    6442.67    1797.72    -118.39      33.93         0.60 ',
      'VDS      767541 34TH AVE                      2 E        16.40    6489.63    1864.76    -118.17      34.72        16.39 ',
      'CMS      767472 VERDUGO RD                    2 E        16.74    6491.78    1866.11    -118.23      34.12        16.73 ',
    ].join('\n'),
  );
  assert.deepEqual(stations.map((s) => [s.id, s.route, s.dir]), [['716402', '105', 'W']]);

  const speeds = parseWebupdate('VDS  716402  1 13  14 100\nVDS  767494  0  0   0   0\n### Created');
  assert.deepEqual([...speeds], [['716402', 13]]);

  const { lat, lon } = stations[0];
  const roads = [
    { id: 'way/1', highway: 'motorway', ref: 'I 105', mid: [lat, lon] as [number, number], dir: 'W' },
    { id: 'way/2', highway: 'motorway', ref: 'I 105', mid: [lat, lon] as [number, number], dir: 'E' },
    { id: 'way/3', highway: 'primary', maxspeed: '45 mph', mid: [lat, lon] as [number, number], dir: 'N' },
    { id: 'way/4', highway: 'tertiary', mid: [lat, lon] as [number, number], dir: 'N' },
  ];
  const { freeways, streets } = segmentSpeeds(roads, stations, speeds);
  assert.deepEqual(freeways, [['way/1', { speed: 13, station: '716402' }]]);
  assert.deepEqual(streets, [
    ['way/3', { speed: 9, limit: 45, estimated: true }],
    ['way/4', { speed: 6, limit: 30, estimated: true }],
  ]);
});

test('keeps in-service cameras inside the LAX box', () => {
  const cam = (index: string, lat: string, inService = 'true') => ({
    cctv: { index, inService, location: { locationName: index, latitude: lat, longitude: '-118.39' }, imageData: { static: { currentImageURL: `https://x/${index}.jpg` } } },
  });
  const out = parseCameras({ data: [cam('a', '33.92'), cam('b', '34.5'), cam('c', '33.92', 'false')] });
  assert.deepEqual(out.map((c) => c.id), ['a']);
});

test('service roads get no street estimate', () => {
  const stations = parseWebinit('VDS      716402 SEPULVEDA / SELBY           105 W         0.60    6442.67    1797.72    -118.39      33.93         0.60 ');
  const { streets } = segmentSpeeds([{ id: 'way/9', highway: 'service', mid: [stations[0].lat, stations[0].lon], dir: 'N' }], stations, new Map([['716402', 40]]));
  assert.deepEqual(streets, []);
});
