import { readFileSync } from 'node:fs';

type Feature = { properties: Record<string, string>; geometry: { type: string; coordinates: number[] } };
const { features } = JSON.parse(readFileSync(new URL('../data/airfield.geojson', import.meta.url), 'utf8')) as { features: Feature[] };
const gates = features.filter((f) => f.geometry.type === 'Point' && f.properties.ref);

// Gate ref within ~40 m of a parked aircraft, if any.
export function gateAt(lat: number, lon: number) {
  let best: string | undefined;
  let bestD = 40;
  for (const g of gates) {
    const [glon, glat] = g.geometry.coordinates;
    const d = Math.hypot((glat - lat) * 111_000, (glon - lon) * 92_000); // metres at LAX latitude
    if (d < bestD) [best, bestD] = [g.properties.ref, d];
  }
  return best;
}
