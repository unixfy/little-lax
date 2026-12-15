// One-off: pull the LAX-area OSM extract into data/*.geojson. Rerun by hand only.
import { writeFile } from 'node:fs/promises';

const BBOX = '33.90,-118.45,33.97,-118.36'; // south,west,north,east
const query = `[out:json][timeout:90];
(
  way["aeroway"~"^(runway|taxiway|apron|terminal)$"](${BBOX});
  node["aeroway"~"^(gate|parking_position)$"](${BBOX});
  way["highway"~"^(motorway|motorway_link|trunk|primary|secondary|tertiary)$"](${BBOX});
);
out geom;`;

const KEEP = ['aeroway', 'highway', 'ref', 'name', 'maxspeed'];
const AREAS = new Set(['apron', 'terminal']);

type El = { type: string; id: number; lat?: number; lon?: number; tags: Record<string, string>; geometry?: { lat: number; lon: number }[] };

const res = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  body: new URLSearchParams({ data: query }),
  headers: { 'User-Agent': 'little-lax-osm-extract' },
});
if (!res.ok) throw new Error(`Overpass ${res.status}`);
const { elements } = (await res.json()) as { elements: El[] };

const airfield: object[] = [];
const roads: object[] = [];
for (const el of elements) {
  const properties: Record<string, string | number> = { id: `${el.type}/${el.id}` };
  for (const k of KEEP) if (el.tags[k]) properties[k] = el.tags[k];
  let geometry;
  if (el.type === 'node') {
    geometry = { type: 'Point', coordinates: [el.lon, el.lat] };
  } else {
    const line = el.geometry!.map((p) => [p.lon, p.lat]);
    geometry = AREAS.has(el.tags.aeroway) ? { type: 'Polygon', coordinates: [line] } : { type: 'LineString', coordinates: line };
  }
  (el.tags.highway ? roads : airfield).push({ type: 'Feature', properties, geometry });
}

for (const [name, features] of [['airfield', airfield], ['roads', roads]] as const) {
  await writeFile(new URL(`../data/${name}.geojson`, import.meta.url), JSON.stringify({ type: 'FeatureCollection', features }));
  console.log(`${name}: ${features.length} features`);
}
