// Aircraft drawn from real dimensions: each ICAO type maps to length, wingspan and engine layout,
// and the silhouette is built from those numbers so a 737 and an A380 read true to scale.
type Engines = 'wing2' | 'wing4' | 'tail2' | 'tail3' | 'prop2' | 'prop1' | 'heli';
export type Spec = { name: string; length: number; span: number; engines: Engines };

const s = (name: string, length: number, span: number, engines: Engines = 'wing2'): Spec => ({ name, length, span, engines });

const TYPES: Record<string, Spec> = {
	A319: s('Airbus A319', 33.8, 35.8), A320: s('Airbus A320', 37.6, 35.8), A20N: s('Airbus A320neo', 37.6, 35.8),
	A321: s('Airbus A321', 44.5, 35.8), A21N: s('Airbus A321neo', 44.5, 35.8), BCS3: s('Airbus A220-300', 38.7, 35.1),
	B737: s('Boeing 737-700', 33.6, 35.8), B738: s('Boeing 737-800', 39.5, 35.8), B739: s('Boeing 737-900', 42.1, 35.8),
	B38M: s('Boeing 737 MAX 8', 39.5, 35.9), B39M: s('Boeing 737 MAX 9', 42.2, 35.9), B752: s('Boeing 757-200', 47.3, 38.0),
	B753: s('Boeing 757-300', 54.4, 38.0), B763: s('Boeing 767-300', 54.9, 47.6), B764: s('Boeing 767-400', 61.4, 51.9),
	B772: s('Boeing 777-200', 63.7, 60.9), B77L: s('Boeing 777-200LR', 63.7, 64.8), B77W: s('Boeing 777-300ER', 73.9, 64.8),
	B788: s('Boeing 787-8', 56.7, 60.1), B789: s('Boeing 787-9', 62.8, 60.1), B78X: s('Boeing 787-10', 68.3, 60.1),
	A332: s('Airbus A330-200', 58.8, 60.3), A333: s('Airbus A330-300', 63.7, 60.3), A339: s('Airbus A330-900', 63.7, 64.0),
	A359: s('Airbus A350-900', 66.8, 64.8), A35K: s('Airbus A350-1000', 73.8, 64.8),
	A388: s('Airbus A380', 72.7, 79.8, 'wing4'), B744: s('Boeing 747-400', 70.7, 64.4, 'wing4'), B748: s('Boeing 747-8', 76.3, 68.4, 'wing4'),
	MD11: s('McDonnell Douglas MD-11', 61.6, 51.7, 'tail3'), B712: s('Boeing 717', 37.8, 28.4, 'tail2'),
	E170: s('Embraer 170', 29.9, 26.0), E75L: s('Embraer 175', 31.7, 26.0), E75S: s('Embraer 175', 31.7, 26.0), E190: s('Embraer 190', 36.2, 28.7),
	CRJ2: s('Bombardier CRJ200', 26.8, 21.2, 'tail2'), CRJ7: s('Bombardier CRJ700', 32.5, 23.2, 'tail2'), CRJ9: s('Bombardier CRJ900', 36.4, 24.9, 'tail2'),
	DH8D: s('De Havilland Dash 8-400', 32.8, 28.4, 'prop2'), AT76: s('ATR 72-600', 27.2, 27.1, 'prop2'),
	GLF5: s('Gulfstream G550', 29.4, 28.5, 'tail2'), GLF6: s('Gulfstream G650', 30.4, 30.4, 'tail2'), GL7T: s('Bombardier Global 7500', 33.8, 31.7, 'tail2'),
	CL35: s('Bombardier Challenger 350', 20.9, 21.0, 'tail2'), C68A: s('Cessna Citation Latitude', 18.97, 22.05, 'tail2'),
	PC12: s('Pilatus PC-12', 14.4, 16.3, 'prop1'), C172: s('Cessna 172', 8.3, 11.0, 'prop1'), C208: s('Cessna Caravan', 11.5, 15.9, 'prop1'),
};

// Fallbacks by ADS-B emitter category when the type is unknown.
const BY_CATEGORY: Record<string, Spec> = {
	A1: s('Light aircraft', 9, 11, 'prop1'), A2: s('Small aircraft', 20, 20, 'tail2'), A3: s('Airliner', 38, 35),
	A4: s('Boeing 757', 47.3, 38), A5: s('Widebody', 64, 61), A7: s('Helicopter', 12, 11, 'heli'),
};

export function specFor(type?: string, category?: string): Spec {
	return (type && TYPES[type]) || (category && BY_CATEGORY[category]) || (type?.startsWith('H') ? BY_CATEGORY.A7 : BY_CATEGORY.A3);
}

const cache = new Map<Spec, Path2D>();

// Silhouette in metres, nose pointing up (negative y), centred on the wing root.
export function silhouette(spec: Spec): Path2D {
	const hit = cache.get(spec);
	if (hit) return hit;
	const { length: L, span: S, engines } = spec;
	const p = new Path2D();
	const nose = -L * 0.48;
	const w = engines === 'heli' ? L * 0.18 : Math.max(L * 0.075, 1.4); // fuselage half-width
	if (engines === 'heli') {
		p.ellipse(0, -L * 0.15, w * 1.4, L * 0.22, 0, 0, Math.PI * 2);
		p.rect(-w * 0.25, 0, w * 0.5, L * 0.45);
		p.rect(-w * 1.2, L * 0.42, w * 2.4, w * 0.4);
		cache.set(spec, p);
		return p;
	}
	// fuselage: rounded nose, tapered tail cone
	p.moveTo(0, nose);
	p.bezierCurveTo(w, nose, w, nose + w * 2, w, nose + w * 3);
	p.lineTo(w, L * 0.3);
	p.lineTo(w * 0.35, L * 0.52);
	p.lineTo(-w * 0.35, L * 0.52);
	p.lineTo(-w, L * 0.3);
	p.lineTo(-w, nose + w * 3);
	p.bezierCurveTo(-w, nose + w * 2, -w, nose, 0, nose);
	p.closePath();
	// wings: jets swept back, props straight
	const swept = !engines.startsWith('prop');
	const root = L * 0.17, tip = L * 0.05, sweep = swept ? S * 0.22 : 0, lead = -L * 0.08;
	for (const d of [1, -1]) {
		p.moveTo(d * w, lead);
		p.lineTo((d * S) / 2, lead + sweep);
		p.lineTo((d * S) / 2, lead + sweep + tip);
		p.lineTo(d * w, lead + root);
		p.closePath();
		// tailplane
		const ts = S * 0.17, tl = L * 0.36;
		p.moveTo(d * w * 0.6, tl);
		p.lineTo(d * ts, tl + (swept ? ts * 0.5 : 0));
		p.lineTo(d * ts, tl + (swept ? ts * 0.5 : 0) + L * 0.04);
		p.lineTo(d * w * 0.4, tl + L * 0.11);
		p.closePath();
	}
	// engines
	const pod = (x: number, y: number, r: number, len: number) => {
		p.moveTo(x + r, y);
		p.ellipse(x, y, r, len, 0, 0, Math.PI * 2);
	};
	const er = Math.max(S * 0.028, 0.8);
	if (engines === 'wing2') for (const d of [1, -1]) pod(d * S * 0.18, lead + sweep * 0.3, er, er * 2.6);
	if (engines === 'wing4') for (const d of [1, -1]) for (const f of [0.17, 0.32]) pod(d * S * f, lead + sweep * f * 1.6, er * 0.85, er * 2.3);
	if (engines === 'tail2' || engines === 'tail3') for (const d of [1, -1]) pod(d * (w + er), L * 0.25, er, er * 2.4);
	if (engines === 'prop2') for (const d of [1, -1]) pod(d * S * 0.2, lead - er, er * 0.8, er * 2.4);
	cache.set(spec, p);
	return p;
}

// Airline names for the card, keyed by ICAO callsign prefix.
export const AIRLINES: Record<string, string> = {
	AAL: 'American Airlines', UAL: 'United Airlines', DAL: 'Delta Air Lines', SWA: 'Southwest Airlines', ASA: 'Alaska Airlines',
	JBU: 'JetBlue', SKW: 'SkyWest', QXE: 'Horizon Air', ENY: 'Envoy', FFT: 'Frontier', NKS: 'Spirit', HAL: 'Hawaiian Airlines',
	ACA: 'Air Canada', WJA: 'WestJet', BAW: 'British Airways', VIR: 'Virgin Atlantic', AFR: 'Air France', DLH: 'Lufthansa',
	KLM: 'KLM', QFA: 'Qantas', ANZ: 'Air New Zealand', KAL: 'Korean Air', AAR: 'Asiana', ANA: 'All Nippon Airways',
	JAL: 'Japan Airlines', CPA: 'Cathay Pacific', EVA: 'EVA Air', CAL: 'China Airlines', SIA: 'Singapore Airlines',
	UAE: 'Emirates', QTR: 'Qatar Airways', ETD: 'Etihad', THY: 'Turkish Airlines', AMX: 'Aeromexico', VOI: 'Volaris',
	VIV: 'VivaAerobus', AVA: 'Avianca', LAN: 'LATAM', CMP: 'Copa Airlines', FDX: 'FedEx', UPS: 'UPS', GTI: 'Atlas Air',
	CKS: 'Kalitta Air', ABX: 'ABX Air', SCX: 'Sun Country', AAY: 'Allegiant', MXY: 'Breeze Airways',
	PAL: 'Philippine Airlines', CES: 'China Eastern', CSN: 'China Southern', CCA: 'Air China', SAS: 'SAS', FJI: 'Fiji Airways', TAI: 'Avianca El Salvador',
};
