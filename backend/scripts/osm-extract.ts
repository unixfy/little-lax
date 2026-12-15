// One-off: pull the LAX-area OSM extract into data/*.geojson. Rerun by hand only.
import { writeFile } from 'node:fs/promises';

const BBOX = '33.90,-118.45,33.97,-118.36'; // south,west,north,east
const CORE = '33.925,-118.44,33.955,-118.37'; // buildings only around the airport, to keep the file small
const query = `[out:json][timeout:90];
(
  way["aeroway"~"^(runway|taxiway|apron|terminal)$"](${BBOX});
  node["aeroway"~"^(gate|parking_position)$"](${BBOX});
  way["highway"~"^(motorway|motorway_link|trunk|primary|secondary|tertiary|residential|unclassified|living_street)$"](${BBOX});
  node["natural"="tree"](${BBOX});
  way["building"](${BBOX});
  way["highway"="service"]["service"!~"parking_aisle|drive-through"](${CORE});
  way["landuse"~"^(grass|meadow|recreation_ground)$"](${BBOX});
  way["leisure"~"^(park|golf_course|pitch)$"](${BBOX});
  way["natural"~"^(grassland|scrub|sand|beach|water)$"](${BBOX});
  way["natural"="coastline"](${BBOX});
  way["amenity"="parking"](${CORE});
  way["railway"~"^(light_rail|subway|monorail)$"](${BBOX});
  node["railway"="station"](${BBOX});
);
out geom;`;

const round = (n: number) => Math.round(n * 1e6) / 1e6; // ~10 cm, halves file size
const KEEP = ['aeroway', 'highway', 'ref', 'name', 'maxspeed', 'lanes', 'building', 'height', 'railway', 'bridge', 'layer', 'landuse', 'leisure', 'natural', 'amenity', 'parking', 'oneway'];
const AREAS = new Set(['apron', 'terminal']);
const FILES = { airfield: [] as object[], roads: [] as object[], buildings: [] as object[], transit: [] as object[], land: [] as object[] };

type El = { type: string; id: number; lat?: number; lon?: number; tags: Record<string, string>; geometry?: { lat: number; lon: number }[] };

const res = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  body: new URLSearchParams({ data: query }),
  headers: { 'User-Agent': 'little-lax-osm-extract' },
});
if (!res.ok) throw new Error(`Overpass ${res.status}`);
const { elements } = (await res.json()) as { elements: El[] };

for (const el of elements) {
  // Buildings are only drawn, never looked up, so they skip the id (a sixth of that file).
  const properties: Record<string, string | number> = el.tags.building ? {} : { id: `${el.type}/${el.id}` };
  for (const k of KEEP) if (el.tags[k]) properties[k] = el.tags[k];
  let geometry;
  if (el.type === 'node') {
    geometry = { type: 'Point', coordinates: [round(el.lon!), round(el.lat!)] };
  } else {
    const line = el.geometry!.map((p) => [round(p.lon), round(p.lat)]);
    const land = (el.tags.landuse || el.tags.leisure || el.tags.natural || el.tags.amenity) && el.tags.natural !== 'coastline';
    geometry = AREAS.has(el.tags.aeroway) || el.tags.building || land ? { type: 'Polygon', coordinates: [line] } : { type: 'LineString', coordinates: line };
  }
  const file = el.tags.building ? 'buildings' : el.tags.railway ? 'transit' : el.tags.highway ? 'roads' : el.tags.aeroway ? 'airfield' : 'land';
  FILES[file].push({ type: 'Feature', properties, geometry });
}

for (const [name, features] of Object.entries(FILES)) {
  await writeFile(new URL(`../data/${name}.geojson`, import.meta.url), JSON.stringify({ type: 'FeatureCollection', features }));
  console.log(`${name}: ${features.length} features`);
}
