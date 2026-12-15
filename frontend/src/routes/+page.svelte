<script lang="ts">
	import { onMount } from 'svelte';
	import * as maplibregl from 'maplibre-gl';
	import 'maplibre-gl/dist/maplibre-gl.css';
	// Vite bundles maplibre, so it cannot find its worker next to itself; point it there explicitly.
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
	import mark from '#lib/assets/favicon.svg';
	import { PUBLIC_BACKEND_URL } from '$app/env/public';
	import { connect, type State, type Item } from '#lib/live.ts';
	import { createScene, arrivalOrder, roadWidthExpression, lanesOf, DECKS_FROM, INK, type Hit } from '#lib/scene.ts';
	import { runways as findRunways, runwayPaint, trees, parkedCars, rooftops, freewayProfiles, freewayDecks, tintBuildings, ocean, gates, holdShorts, parapets } from '#lib/detail.ts';
	import { silhouette, specFor, AIRLINES } from '#lib/aircraft.ts';

	let container: HTMLDivElement;
	let overlay: HTMLCanvasElement;
	let cardArt = $state<HTMLCanvasElement>();
	let loading = $state(true);
	let live = $state(false);
	let selected = $state<Hit | null>(null);
	let item = $state<Item | null>(null);
	let arrivalNo = $state<number | undefined>();
	let legendOpen = $state(true);
	let cameraLoadedAt = $state('');

	// Only estimated jams get ink; every other street stays plain.
	const STREET_JAM: maplibregl.ExpressionSpecification = ['case', ['<', ['coalesce', ['feature-state', 'ratio'], 1], 0.6], 1, 0];

	// Print textures for the ground: hatching and stipple in the card's own inks.
	function texture(draw: (g: CanvasRenderingContext2D) => void, size = 12) {
		const c = document.createElement('canvas');
		c.width = c.height = size;
		const g = c.getContext('2d')!;
		draw(g);
		return g.getImageData(0, 0, size, size);
	}
	const TEXTURES = {
		grass: (g: CanvasRenderingContext2D) => {
			g.fillStyle = '#c9d6c9';
			g.fillRect(0, 0, 12, 12);
			g.strokeStyle = 'rgba(31,42,68,0.22)';
			g.beginPath();
			g.moveTo(0, 12);
			g.lineTo(12, 0);
			g.stroke();
		},
		water: (g: CanvasRenderingContext2D) => {
			g.fillStyle = '#b4c3d3';
			g.fillRect(0, 0, 12, 12);
			g.strokeStyle = 'rgba(31,42,68,0.3)';
			g.beginPath();
			g.moveTo(1, 4);
			g.quadraticCurveTo(4, 2, 7, 4);
			g.stroke();
		},
		sand: (g: CanvasRenderingContext2D) => {
			g.fillStyle = '#e6dcb9';
			g.fillRect(0, 0, 12, 12);
			g.fillStyle = 'rgba(31,42,68,0.25)';
			for (const [x, y] of [[2, 3], [8, 2], [5, 8], [10, 10]]) g.fillRect(x, y, 1, 1);
		},
		parking: (g: CanvasRenderingContext2D) => {
			g.fillStyle = '#c4ccd1';
			g.fillRect(0, 0, 12, 12);
			g.fillStyle = INK.white;
			g.fillRect(0, 0, 1, 6); // painted stall lines
		}
	};

	function phase(a: Item, n?: number) {
		if (n) return `Number ${n} to land`;
		if (!a.onGround) return (a.vrate ?? 0) > 300 ? 'Climbing out' : 'In the air';
		if (a.gate) return `Parked at gate ${a.gate}`;
		return a.speed > 3 ? 'Taxiing' : 'On the ground';
	}

	// Draw the selected aircraft large on the card, the same shape as on the map.
	$effect(() => {
		if (!cardArt || selected?.kind !== 'aircraft' || !item) return;
		const spec = specFor(item.type, item.category);
		const ctx = cardArt.getContext('2d')!;
		const dpr = devicePixelRatio || 1;
		const [w, h] = [cardArt.clientWidth, cardArt.clientHeight];
		[cardArt.width, cardArt.height] = [w * dpr, h * dpr];
		const k = Math.min((w - 24) / spec.span, (h - 24) / spec.length);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.translate(w / 2, h / 2);
		ctx.save();
		ctx.translate(2, 1.5); // the yellow pass prints off register
		ctx.scale(k, k);
		ctx.fillStyle = INK.yellow;
		ctx.fill(silhouette(spec));
		ctx.restore();
		ctx.scale(k, k);
		ctx.fillStyle = INK.white;
		ctx.fill(silhouette(spec));
		ctx.strokeStyle = INK.navy;
		ctx.lineWidth = 1.4 / k;
		ctx.lineJoin = 'round';
		ctx.stroke(silhouette(spec));
	});

	onMount(() => {
		maplibregl.setWorkerUrl(workerUrl);
		// Empty in dev: the Vite proxy forwards /geo and /ws from this origin to the backend.
		const backend = PUBLIC_BACKEND_URL || location.origin;
		const fixture = new URLSearchParams(location.search).has('fixture');
		const wide = matchMedia('(min-width: 720px)').matches;
		let state: State = {};
		let raf = 0;
		let close: (() => void) | undefined;
		legendOpen = wide;

		const map = new maplibregl.Map({
			container,
			style: {
				version: 8,
				// Light from nearly overhead, so walls print as one flat tint instead of a soft gradient.
				light: { anchor: 'viewport', color: '#ffffff', intensity: 0.3, position: [1.15, 210, 20] },
				sources: {},
				layers: [{ id: 'ground', type: 'background', paint: { 'background-color': INK.ground } }]
			},
			hash: true, // the camera lives in the URL, so a view can be shared
			center: wide ? [-118.397, 33.943] : [-118.383, 33.946], // phones: keep the 405 and its shield in frame
			zoom: wide ? 13.3 : 12.7,
			pitch: wide ? 48 : 40, // flatter on phones so the district fills the tall screen
			bearing: -12,
			minZoom: 11.5,
			maxZoom: 18.5,
			maxBounds: [[-118.5, 33.86], [-118.31, 34.01]],
			attributionControl: false
		});
		map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

		map.on('load', async () => {
			const geo = (name: string) => fetch(`${backend}/geo/${name}.geojson`).then((r) => r.json());
			const [airfield, roads, buildings, transit, land] = await Promise.all(['airfield', 'roads', 'buildings', 'transit', 'land'].map(geo));
			land.features.push(...ocean(land.features));
			map.addSource('airfield', { type: 'geojson', data: airfield });
			map.addSource('roads', { type: 'geojson', data: roads, promoteId: 'id' });
			tintBuildings(buildings.features);
			map.addSource('buildings', { type: 'geojson', data: buildings });
			map.addSource('transit', { type: 'geojson', data: transit });
			map.addSource('land', { type: 'geojson', data: land });
			for (const [name, draw] of Object.entries(TEXTURES)) map.addImage(name, texture(draw));
			const isPoly: maplibregl.ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
			const is = (k: string, v: string | string[]): maplibregl.ExpressionSpecification => ['match', ['get', k], v, true, false];
			// A true width in metres when zoomed in, never thinner than `min` pixels zoomed out.
			const metres = (m: number, min: number): maplibregl.ExpressionSpecification => ['interpolate', ['exponential', 2], ['zoom'], 12, min, 15, Math.max(m / 4, min), 20, m * 8.06];
			const collection = (features: object[]) => ({ type: 'FeatureCollection', features }) as maplibregl.GeoJSONSourceSpecification['data'];
			const rw = findRunways(airfield.features);
			const profiles = freewayProfiles(roads.features);
			const extrude = (id: string, data: object[], minzoom: number, color: maplibregl.DataDrivenPropertyValueSpecification<string>, base: string | number, top: string) => {
				map.addSource(id, { type: 'geojson', data: collection(data) });
				map.addLayer({ id, type: 'fill-extrusion', source: id, minzoom, paint: { 'fill-extrusion-color': color, 'fill-extrusion-base': typeof base === 'number' ? base : ['get', base], 'fill-extrusion-height': ['get', top], 'fill-extrusion-vertical-gradient': false } });
			};
			const freeway = is('highway', ['motorway', 'motorway_link']);
			const isLine: maplibregl.ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];

			const landKind: maplibregl.ExpressionSpecification = ['coalesce', ['get', 'natural'], ['get', 'landuse'], ['get', 'leisure'], ['get', 'amenity']];
			map.addLayer({
				id: 'land',
				type: 'fill',
				source: 'land',
				paint: { 'fill-pattern': ['match', landKind, 'water', 'water', ['sand', 'beach'], 'sand', 'parking', 'parking', 'grass'] }
			});
			map.addLayer({ id: 'aprons', type: 'fill', source: 'airfield', filter: ['all', isPoly, is('aeroway', 'apron')], paint: { 'fill-color': '#c6cfd5' } });
			map.addLayer({ id: 'taxiways', type: 'line', source: 'airfield', filter: is('aeroway', 'taxiway'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#b9c3c9', 'line-width': metres(23, 1.5) } });
			map.addLayer({ id: 'taxi-lines', type: 'line', source: 'airfield', filter: is('aeroway', 'taxiway'), minzoom: 14.5, paint: { 'line-color': INK.yellow, 'line-width': 1 } });
			map.addLayer({ id: 'runways', type: 'line', source: 'airfield', filter: is('aeroway', 'runway'), paint: { 'line-color': INK.navy, 'line-width': metres(46, 5) } });
			map.addLayer({ id: 'runway-lines', type: 'line', source: 'airfield', filter: is('aeroway', 'runway'), maxzoom: 14, paint: { 'line-color': INK.white, 'line-width': 1, 'line-dasharray': [6, 6] } });
			map.addSource('runway-paint', { type: 'geojson', data: collection(runwayPaint(rw)) });
			map.addLayer({ id: 'runway-paint', type: 'fill', source: 'runway-paint', minzoom: 14, paint: { 'fill-color': INK.white } });
			const stands = gates(airfield.features, buildings.features);
			map.addSource('yellow-paint', { type: 'geojson', data: collection([...holdShorts(rw, airfield.features), ...stands.leadIns]) });
			map.addLayer({ id: 'yellow-paint', type: 'fill', source: 'yellow-paint', minzoom: 15, paint: { 'fill-color': INK.yellow } });
			// Where the data ends: a dashed trim line, like the cut mark on a printed card.
			map.addSource('trim', { type: 'geojson', data: collection([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-118.45, 33.9], [-118.36, 33.9], [-118.36, 33.97], [-118.45, 33.97], [-118.45, 33.9]] } }]) });
			map.addLayer({ id: 'trim', type: 'line', source: 'trim', paint: { 'line-color': INK.navy, 'line-width': 1.2, 'line-dasharray': [6, 4], 'line-opacity': 0.6 } });
			map.addLayer({ id: 'gates', type: 'circle', source: 'airfield', filter: ['==', ['geometry-type'], 'Point'], minzoom: 15.5, paint: { 'circle-radius': 2, 'circle-color': INK.navy } });

			const bridge: maplibregl.ExpressionSpecification = ['has', 'bridge'];
			map.addLayer({ id: 'service', type: 'line', source: 'roads', filter: is('highway', 'service'), minzoom: 14, paint: { 'line-color': '#c4ccd1', 'line-width': 1.2 } });
			const street: maplibregl.FilterSpecification = ['all', ['!', freeway], ['!', is('highway', 'service')]];
			const overview = ['match', ['get', 'highway'], ['primary', 'trunk'], 2.6, 'secondary', 2, 'tertiary', 1.4, 0.7];
			map.addLayer({ id: 'sidewalks', type: 'line', source: 'roads', filter: street, minzoom: 15, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': INK.white, 'line-width': roadWidthExpression(5, overview) as maplibregl.ExpressionSpecification } });
			map.addLayer({ id: 'streets', type: 'line', source: 'roads', filter: street, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['interpolate', ['linear'], ['zoom'], 14, '#c4ccd1', 16, '#a7b1b8'], 'line-width': roadWidthExpression(0, overview) as maplibregl.ExpressionSpecification } });
			map.addLayer({ id: 'street-centre', type: 'line', source: 'roads', minzoom: DECKS_FROM, filter: ['all', street, ['!=', ['get', 'oneway'], 'yes']], paint: { 'line-color': INK.yellow, 'line-width': 1 } });
			map.addLayer({ id: 'street-jams', type: 'line', source: 'roads', filter: street, maxzoom: DECKS_FROM, paint: { 'line-color': INK.red, 'line-opacity': STREET_JAM, 'line-width': 2.2, 'line-dasharray': [2, 1.5] } });
			// Ground-level freeway first, then overpasses with a shadow so they read as lifted.
			const levels: [string, maplibregl.ExpressionSpecification][] = [['', ['!', bridge]], ['-bridge', bridge]];
			for (const [suffix, level] of levels) {
				const filter: maplibregl.FilterSpecification = ['all', freeway, level];
				if (suffix)
					map.addLayer({ id: 'overpass-shadow', type: 'line', source: 'roads', filter, maxzoom: DECKS_FROM, paint: { 'line-color': INK.navy, 'line-opacity': 0.18, 'line-blur': 2, 'line-translate': [3, 4], 'line-width': roadWidthExpression(4) as maplibregl.ExpressionSpecification } });
				map.addLayer({ id: `freeway-edge${suffix}`, type: 'line', source: 'roads', filter, maxzoom: DECKS_FROM, layout: { 'line-join': 'round' }, paint: { 'line-color': INK.navy, 'line-width': roadWidthExpression(2) as maplibregl.ExpressionSpecification } });
				map.addLayer({ id: `freeway${suffix}`, type: 'line', source: 'roads', filter, maxzoom: DECKS_FROM, layout: { 'line-join': 'round' }, paint: { 'line-color': '#9da8b0', 'line-width': roadWidthExpression() as maplibregl.ExpressionSpecification } });
			}

			map.addLayer({ id: 'rail', type: 'line', source: 'transit', filter: isLine, paint: { 'line-color': INK.navy, 'line-width': 3 } });
			map.addLayer({ id: 'rail-ties', type: 'line', source: 'transit', filter: isLine, paint: { 'line-color': INK.ground, 'line-width': 1, 'line-dasharray': [1, 1] } });

			extrude('trees', trees(land.features, roads.features), 14.5, ['match', ['get', 'kind'], 'trunk', '#4a5670', 'palm', '#6f8f6b', '#8db08f'], 'base', 'top'); // tree green: the one ink added to the card's set, on purpose
			extrude('parked-cars', parkedCars(land.features), 15, ['get', 'c'], 0, 'h');
			const height: maplibregl.ExpressionSpecification = ['coalesce', ['to-number', ['get', 'height']], 6];
			map.addLayer({
				id: 'buildings',
				type: 'fill-extrusion',
				source: 'buildings',
				paint: {
					'fill-extrusion-color': '#c5ccd6', // walls: one pale navy tint
					'fill-extrusion-height': height,
					'fill-extrusion-vertical-gradient': false
				}
			});
			// Roof caps in card white, printed a touch off-register from the walls.
			map.addLayer({
				id: 'roofs',
				type: 'fill-extrusion',
				source: 'buildings',
				minzoom: 14.5,
				paint: {
					'fill-extrusion-color': ['get', 'tint'],
					'fill-extrusion-base': height,
					'fill-extrusion-height': ['+', height, 0.3],
					'fill-extrusion-translate': [2, -2], // visible off-register at a glance
					'fill-extrusion-vertical-gradient': false
				}
			});

			extrude('rooftops', rooftops(buildings.features), 15, '#dcdfdd', 'base', 'top');
			extrude('jet-bridges', stands.bridges, 15, '#c5ccd6', 'base', 'top');
			extrude('freeway-decks', freewayDecks(roads.features, profiles, lanesOf), DECKS_FROM, ['match', ['get', 'kind'], 'deck', '#b3bbc1', 'column', '#98a2a9', 'yellow', INK.yellow, INK.white], 'base', 'top');
			extrude('parapets', parapets(buildings.features), 15, INK.navy, 'base', 'top');

			const scene = createScene(map, overlay, roads.features, transit.features, rw, profiles, airfield.features);
			map.on('click', (e) => {
				selected = scene.pick(e.point.x, e.point.y);
				if (selected?.kind === 'cameras') cameraLoadedAt = new Date().toLocaleTimeString();
			});

			const frame = (now: number) => {
				const arrivals = arrivalOrder(state.aircraft);
				scene.draw(state, selected, arrivals, now);
				item = selected ? (state[selected.kind]?.[selected.id] ?? null) : null;
				arrivalNo = selected ? arrivals.get(selected.id) : undefined;
				raf = requestAnimationFrame(frame);
			};
			raf = requestAnimationFrame(frame);

			const onChange = (s: State, changed: State) => {
				state = s;
				for (const [id, seg] of Object.entries<Record<string, any> | null>(changed.streetSegments ?? {}))
					if (seg) map.setFeatureState({ source: 'roads', id }, { ratio: seg.speed / seg.limit });
					else map.removeFeatureState({ source: 'roads', id });
				if (loading) map.once('idle', () => (loading = false));
			};
			// Wait for the road layer to load so feature-state has features to attach to.
			map.once('idle', () => {
				if (fixture)
					fetch('/fixture.json').then((r) => r.json()).then((data) => {
						for (const items of Object.values<Record<string, any>>(data)) for (const it of Object.values(items)) it.t = Date.now();
						live = true;
						onChange(data, data);
					});
				else close = connect(`${backend.replace(/^http/, 'ws')}/ws`, onChange, (on) => (live = on));
			});
		});
		return () => {
			cancelAnimationFrame(raf);
			close?.();
			map.remove();
		};
	});
</script>

<svelte:head><title>Little LAX</title></svelte:head>

<main>
	<div class="map" bind:this={container}></div>
	<canvas class="overlay" bind:this={overlay} aria-hidden="true"></canvas>

	<header class="band">
		<img src={mark} alt="" width="28" height="28" />
		<div>
			<h1>Little LAX</h1>
			<p>Live model of Los Angeles International</p>
		</div>
		<span class="status" class:off={!live}>{live ? 'Live' : 'Connecting'}</span>
	</header>

	<details class="legend" bind:open={legendOpen}>
		<summary>How to read this card</summary>
		<ol>
			<li>
				<svg viewBox="0 0 44 20" aria-hidden="true"><rect x="0" y="2" width="44" height="16" fill="#9da8b0" stroke="#1f2a44" /><line x1="0" y1="18.5" x2="44" y2="18.5" stroke="#d6402b" stroke-width="2" /><line x1="0" y1="10" x2="44" y2="10" stroke="#fbfaf6" stroke-width=".8" stroke-dasharray="2 3" /><g stroke="#1f2a44" stroke-width=".8"><rect x="4" y="5" width="7" height="3.5" fill="#fbfaf6" /><rect x="22" y="5" width="12" height="3.5" fill="#fbfaf6" /><rect x="3" y="12" width="6" height="3.5" fill="#c3c9cf" /><rect x="10" y="12" width="6" height="3.5" fill="#1f2a44" /><rect x="17" y="12" width="6" height="3.5" fill="#f2b705" /><rect x="24" y="12" width="6" height="3.5" fill="#fbfaf6" /><rect x="31" y="12" width="6" height="3.5" fill="#7d8796" /></g></svg>
				<span><b>Freeway cars</b> are drawn from live Caltrans detector speeds: the slower the traffic, the more packed the lanes. A red edge marks a jam.</span>
			</li>
			<li>
				<svg viewBox="0 0 44 20" aria-hidden="true"><line x1="2" y1="10" x2="42" y2="10" stroke="#c4ccd1" stroke-width="4" /><line x1="2" y1="10" x2="42" y2="10" stroke="#d6402b" stroke-width="2.5" stroke-dasharray="5 4" /></svg>
				<span><b>Dashed red streets</b> are estimated jams, worked out from the nearest freeway detector.</span>
			</li>
			<li>
				<svg viewBox="0 0 44 20" aria-hidden="true"><g stroke="#1f2a44" stroke-width="1.2" fill="#f2b705"><rect x="4" y="6" width="17" height="8" /><rect x="23" y="6" width="17" height="8" /></g></svg>
				<span><b>Yellow trains</b> are Metro C and K Line trains, one block per car.</span>
			</li>
			<li>
				<svg viewBox="0 0 44 20" aria-hidden="true"><path d="M14 10h14l6-5h2l-3 5h5v1h-5l3 5h-2l-6-5H14z" fill="#fbfaf6" stroke="#1f2a44" /><circle cx="8" cy="10" r="6" fill="#1f2a44" /><text x="8" y="13" text-anchor="middle" font-size="8" font-weight="800" fill="#fbfaf6">1</text></svg>
				<span><b>Numbered planes</b> are lined up to land, closest first. Each plane is drawn as its real type.</span>
			</li>
		</ol>
		<p class="credits">© OpenStreetMap contributors · Caltrans · LA Metro · aircraft from adsb.lol (ODbL)</p>
	</details>

	{#if selected && item}
		<aside class="card" aria-live="polite">
			<button class="close" onclick={() => (selected = null)} aria-label="Close">
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2" /></svg>
			</button>
			{#if selected.kind === 'aircraft'}
				<canvas class="art" bind:this={cardArt} aria-hidden="true"></canvas>
				<h2>{AIRLINES[item.callsign?.slice(0, 3)] ?? item.callsign ?? 'Unknown flight'}</h2>
				<p class="sub">{item.callsign ?? ''} · {specFor(item.type, item.category).name}</p>
				<p class="phase">{#if arrivalNo}<span class="num">{arrivalNo}</span>{/if}{phase(item, arrivalNo)}</p>
				<dl>
					<div><dt>Altitude</dt><dd>{item.onGround ? 'Ground' : `${Math.round(item.alt ?? 0).toLocaleString()} ft`}</dd></div>
					<div><dt>Speed</dt><dd>{Math.round(item.speed ?? 0)} kt</dd></div>
					<div><dt>Registration</dt><dd>{item.reg ?? 'n/a'}</dd></div>
				</dl>
			{:else if selected.kind === 'trains'}
				<div class="train-art" aria-hidden="true">{#each Array(item.cars) as _}<span></span>{/each}</div>
				<h2>Metro {item.line} Line</h2>
				<p class="sub">{item.cars}-car train, cars {item.id.replaceAll('-', ', ')}</p>
				<p class="phase"><span class="num">{item.line}</span>{item.status === 'STOPPED_AT' ? 'Stopped at a station' : 'Between stations'}</p>
			{:else}
				<img class="still" src={`${item.image}?t=${cameraLoadedAt}`} alt={`Caltrans camera view: ${item.name}`} />
				<h2>{item.name}</h2>
				<p class="sub">Caltrans camera, still loaded {cameraLoadedAt}</p>
			{/if}
		</aside>
	{/if}

	{#if loading}
		<div class="loader" role="status">
			<svg viewBox="0 0 240 60" aria-hidden="true">
				<line x1="10" y1="44" x2="230" y2="44" stroke="#1f2a44" stroke-width="10" />
				<line x1="14" y1="44" x2="226" y2="44" stroke="#fbfaf6" stroke-width="1.5" stroke-dasharray="8 7" class="dashes" />
				<g class="plane"><path d="M0 0h20l9-7h3l-4 7h8v2h-8l4 7h-3l-9-7H0z" fill="#fbfaf6" stroke="#1f2a44" stroke-width="1.2" transform="translate(44 33) scale(-1 1)" /></g>
			</svg>
			<p><b>Little LAX</b> is loading the airport</p>
		</div>
	{/if}
</main>

<style>
	main {
		position: fixed;
		inset: 0;
		overflow: hidden;
	}
	.map,
	.overlay {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.overlay {
		pointer-events: none;
	}
	.band {
		position: absolute;
		top: 12px;
		left: 12px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 14px 8px 10px;
		background: var(--navy);
		color: var(--white);
		box-shadow: 0 6px 18px rgb(31 42 68 / 0.25);
	}
	.band h1 {
		margin: 0;
		font-size: 1.05rem;
		font-weight: 800;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.band p {
		margin: 1px 0 0;
		font-size: 0.75rem;
		opacity: 0.85;
	}
	.status {
		margin-left: 6px;
		padding: 2px 7px;
		font-size: 0.7rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		background: var(--yellow);
		color: var(--navy);
	}
	.status.off {
		background: transparent;
		color: var(--white);
		outline: 1px solid var(--white);
	}
	.legend {
		position: absolute;
		left: 12px;
		bottom: 12px;
		width: min(330px, calc(100vw - 24px));
		background: var(--white);
		border: 2px solid var(--navy);
		box-shadow: 0 6px 18px rgb(31 42 68 / 0.18);
		font-size: 0.82rem;
		line-height: 1.35;
	}
	.legend summary {
		cursor: pointer;
		padding: 8px 12px;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		font-size: 0.75rem;
		background: var(--yellow);
	}
	.legend ol {
		margin: 0;
		padding: 10px 12px 4px;
		list-style: none;
		counter-reset: step;
		display: grid;
		gap: 10px;
	}
	.legend li {
		display: grid;
		grid-template-columns: 22px 46px 1fr;
		gap: 8px;
		align-items: start;
		counter-increment: step;
	}
	.legend li::before {
		content: counter(step);
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--navy);
		color: var(--white);
		font-weight: 800;
		font-size: 0.7rem;
	}
	.legend svg {
		width: 46px;
		height: 21px;
	}
	.credits {
		margin: 6px 12px 10px;
		font-size: 0.68rem;
		color: var(--navy-soft);
	}
	.card {
		position: absolute;
		top: 12px;
		right: 56px;
		width: 300px;
		padding: 14px 16px 16px;
		background: var(--white);
		border: 2px solid var(--navy);
		box-shadow: 0 10px 28px rgb(31 42 68 / 0.25);
		animation: slide 320ms cubic-bezier(0.16, 1, 0.3, 1);
	}
	@keyframes slide {
		from {
			transform: translateX(24px);
			opacity: 0;
		}
	}
	.close {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
		border: 0;
		background: transparent;
		color: var(--navy);
		cursor: pointer;
	}
	.close svg {
		width: 14px;
		height: 14px;
	}
	.close:hover {
		background: var(--ground);
	}
	.art {
		width: 100%;
		height: 150px;
		display: block;
		background: var(--ground);
	}
	.train-art {
		display: flex;
		gap: 4px;
		padding: 34px 20px;
		background: var(--ground);
	}
	.train-art span {
		flex: 1;
		height: 26px;
		background: var(--yellow);
		outline: 1.5px solid var(--navy);
	}
	.still {
		width: 100%;
		display: block;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		background: var(--ground);
	}
	.card h2 {
		margin: 12px 0 2px;
		font-size: 1.25rem;
		font-weight: 800;
		line-height: 1.15;
		text-wrap: balance;
	}
	.sub {
		margin: 0;
		font-size: 0.8rem;
		color: var(--navy-soft);
	}
	.phase {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 12px 0 0;
		font-weight: 600;
	}
	.num {
		display: grid;
		place-items: center;
		min-width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--red);
		color: var(--white);
		font-size: 0.72rem;
		font-weight: 800;
	}
	dl {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
		margin: 14px 0 0;
		padding-top: 12px;
		border-top: 2px solid var(--navy);
	}
	dt {
		font-size: 0.65rem;
		font-weight: 800;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--navy-soft);
	}
	dd {
		margin: 2px 0 0;
		font-weight: 600;
	}
	.loader {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 8px;
		background: var(--ground);
	}
	.loader svg {
		width: 240px;
	}
	.loader p {
		margin: 0;
		font-size: 0.9rem;
	}
	.plane {
		animation: takeoff 2.4s cubic-bezier(0.55, 0, 0.45, 1) infinite;
	}
	.dashes {
		animation: roll 0.6s linear infinite;
	}
	@keyframes takeoff {
		60% {
			transform: translate(150px, 0);
		}
		100% {
			transform: translate(210px, -30px) rotate(-12deg);
			opacity: 0;
		}
	}
	@keyframes roll {
		to {
			stroke-dashoffset: -15;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.plane,
		.dashes,
		.card {
			animation: none;
		}
	}
	:global(.maplibregl-ctrl-group) {
		border-radius: 0;
		border: 2px solid var(--navy);
		box-shadow: none;
	}
	@media (max-width: 719px) {
		.band p {
			display: none;
		}
		.card {
			top: auto;
			right: 0;
			bottom: 0;
			left: 0;
			width: auto;
			border-width: 2px 0 0;
			animation-name: rise;
		}
		@keyframes rise {
			from {
				transform: translateY(24px);
				opacity: 0;
			}
		}
		.art {
			height: 120px;
		}
	}
</style>
