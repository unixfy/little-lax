// shortcut: crowdsourced ADS-B (adsb.lol, ODbL) stands in for FAA SWIM, delete once C5 (swim.ts) works live.
import { poll, upsert } from './state.ts';
import { gateAt } from './gates.ts';

type Ac = { hex: string; flight?: string; r?: string; t?: string; category?: string; lat?: number; lon?: number; alt_baro?: number | 'ground'; baro_rate?: number; gs?: number; track?: number; true_heading?: number };

export function startAdsb() {
  poll('adsb', 5000, async () => {
    const res = await fetch('https://api.adsb.lol/v2/lat/33.9425/lon/-118.4081/dist/15', { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`adsb.lol ${res.status}`);
    const { ac } = (await res.json()) as { ac: Ac[] };
    for (const a of ac) {
      if (a.lat == null || a.lon == null) continue;
      const onGround = a.alt_baro === 'ground';
      const speed = a.gs ?? 0;
      const common = { lat: a.lat, lon: a.lon, heading: a.track ?? a.true_heading ?? 0, speed, modeS: a.hex, callsign: a.flight?.trim() || a.r };
      // ADS-B emitter categories C1/C2 are surface vehicles.
      if (a.category === 'C1' || a.category === 'C2') upsert('vehicles', a.hex, common);
      else
        upsert('aircraft', a.hex, {
          ...common,
          alt: onGround ? 0 : a.alt_baro,
          onGround,
          type: a.t,
          category: a.category,
          vrate: a.baro_rate,
          reg: a.r,
          gate: onGround && speed < 1 ? gateAt(a.lat, a.lon) : undefined,
        });
    }
  });
}
