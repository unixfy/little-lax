<script lang="ts">
	import { onMount } from 'svelte';
	import * as maplibregl from 'maplibre-gl';
	import 'maplibre-gl/dist/maplibre-gl.css';
	// Vite bundles maplibre, so it cannot find its worker next to itself; point it there explicitly.
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
	import { PUBLIC_BACKEND_URL } from '$app/env/public';
	import { connect, type State } from '#lib/live.ts';

	let container: HTMLDivElement;

	// Speed as a share of free flow: red when crawling, green at the limit.
	const SPEED_COLOR: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['feature-state', 'ratio'], 0.2, '#d7301f', 0.5, '#fc8d59', 0.8, '#91cf60', 1, '#1a9850'];
	const AREA_COLOR = { apron: '#e4e4e4', terminal: '#c9c4bb' };

	const points = (items: Record<string, any> = {}) => ({
		type: 'FeatureCollection' as const,
		features: Object.entries(items).map(([id, p]) => ({
			type: 'Feature' as const,
			properties: { ...p, id },
			geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] }
		}))
	});

	// Dead-reckon aircraft from their last report so they glide between ~5 s updates.
	function extrapolate(items: Record<string, any> = {}) {
		const now = Date.now();
		const moved: Record<string, any> = {};
		for (const [id, a] of Object.entries(items)) {
			const m = Math.min((now - a.t) / 1000, 10) * a.speed * 0.5144; // knots -> metres travelled
			const h = (a.heading * Math.PI) / 180;
			moved[id] = { ...a, lat: a.lat + (m * Math.cos(h)) / 111_000, lon: a.lon + (m * Math.sin(h)) / 92_000 };
		}
		return moved;
	}

	// A small arrow icon, drawn once, rotated per aircraft by heading.
	function arrow(size: number, color: string) {
		const c = document.createElement('canvas');
		c.width = c.height = size;
		const g = c.getContext('2d')!;
		g.fillStyle = color;
		g.beginPath();
		g.moveTo(size / 2, 0);
		g.lineTo(size * 0.9, size);
		g.lineTo(size / 2, size * 0.75);
		g.lineTo(size * 0.1, size);
		g.fill();
		return g.getImageData(0, 0, size, size);
	}

	onMount(() => {
		maplibregl.setWorkerUrl(workerUrl);
		let timer: ReturnType<typeof setInterval>;
		let close: (() => void) | undefined;
		// Empty in dev: the Vite proxy forwards /geo and /ws from this origin to the backend.
		const backend = PUBLIC_BACKEND_URL || location.origin;
		const map = new maplibregl.Map({
			container,
			style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#f6f4ef' } }] },
			center: [-118.405, 33.94],
			zoom: 13.4,
			attributionControl: false
		});
		map.addControl(
			new maplibregl.AttributionControl({
				customAttribution: [
					'© OpenStreetMap contributors',
					'Aircraft: adsb.lol (ODbL)',
					'Freeways and cameras: Caltrans',
					'Street speeds are estimated from nearby freeway detectors'
				]
			})
		);

		map.on('load', () => {
			map.addImage('plane', arrow(32, '#1d3557'));
			map.addSource('airfield', { type: 'geojson', data: `${backend}/geo/airfield.geojson` });
			map.addSource('roads', { type: 'geojson', data: `${backend}/geo/roads.geojson`, promoteId: 'id' });
			for (const s of ['aircraft', 'vehicles', 'cameras']) map.addSource(s, { type: 'geojson', data: points() });

			map.addLayer({ id: 'areas', type: 'fill', source: 'airfield', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['match', ['get', 'aeroway'], 'terminal', AREA_COLOR.terminal, AREA_COLOR.apron] } });
			map.addLayer({ id: 'runways', type: 'line', source: 'airfield', filter: ['==', ['get', 'aeroway'], 'runway'], paint: { 'line-color': '#555', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 12, 4, 16, 45] } });
			map.addLayer({ id: 'taxiways', type: 'line', source: 'airfield', filter: ['==', ['get', 'aeroway'], 'taxiway'], paint: { 'line-color': '#999', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 12, 1, 16, 12] } });
			map.addLayer({ id: 'gates', type: 'circle', source: 'airfield', filter: ['==', ['geometry-type'], 'Point'], minzoom: 15, paint: { 'circle-radius': 2, 'circle-color': '#888' } });
			map.addLayer({
				id: 'roads',
				type: 'line',
				source: 'roads',
				paint: {
					'line-color': ['case', ['==', ['feature-state', 'ratio'], null], '#c8c8c8', SPEED_COLOR],
					'line-width': ['match', ['get', 'highway'], 'motorway', 4, 'motorway_link', 1.5, 'primary', 2.5, 2]
				}
			});
			map.addLayer({ id: 'vehicles', type: 'circle', source: 'vehicles', paint: { 'circle-radius': 3, 'circle-color': '#e09f3e', 'circle-stroke-width': 1, 'circle-stroke-color': '#fff' } });
			map.addLayer({
				id: 'aircraft',
				type: 'symbol',
				source: 'aircraft',
				layout: { 'icon-image': 'plane', 'icon-size': 0.6, 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true }
			});
			map.addLayer({ id: 'cameras', type: 'circle', source: 'cameras', paint: { 'circle-radius': 5, 'circle-color': '#457b9d', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });

			map.on('click', 'cameras', (e: maplibregl.MapLayerMouseEvent) => {
				const p = e.features![0].properties;
				const box = document.createElement('div');
				const img = Object.assign(document.createElement('img'), { src: `${p.image}?t=${Date.now()}`, alt: `Caltrans camera: ${p.name}`, width: 320 });
				const caption = Object.assign(document.createElement('p'), { textContent: `${p.name}, loaded ${new Date().toLocaleTimeString()}` });
				box.append(img, caption);
				new maplibregl.Popup({ maxWidth: '340px' }).setLngLat(e.lngLat).setDOMContent(box).addTo(map);
			});
			map.on('click', 'aircraft', (e: maplibregl.MapLayerMouseEvent) => {
				const p = e.features![0].properties;
				const text = [p.callsign, p.type, p.onGround ? (p.gate ? `gate ${p.gate}` : 'on ground') : `${p.alt} ft`].filter(Boolean).join(' · ');
				new maplibregl.Popup().setLngLat(e.lngLat).setText(text).addTo(map);
			});

			let state: State = {};
			const src = (id: string) => map.getSource(id) as maplibregl.GeoJSONSource;
			const onChange = (s: State, changed: State) => {
				state = s;
				src('vehicles').setData(points(s.vehicles));
				src('cameras').setData(points(s.cameras));
				for (const kind of ['freewaySegments', 'streetSegments'])
					for (const [id, seg] of Object.entries<Record<string, any> | null>(changed[kind] ?? {}))
						if (seg) map.setFeatureState({ source: 'roads', id }, { ratio: seg.speed / (seg.limit ?? 65) });
						else map.removeFeatureState({ source: 'roads', id });
			};
			// 10 updates a second looks smooth at this zoom and is far cheaper than every frame.
			timer = setInterval(() => src('aircraft').setData(points(extrapolate(state.aircraft))), 100);

			// Wait for the road layer to load so feature-state has features to attach to.
			map.once('idle', () => {
			if (new URLSearchParams(location.search).has('fixture'))
				fetch('/fixture.json').then((r) => r.json()).then((data) => {
					for (const items of Object.values<Record<string, any>>(data)) for (const item of Object.values(items)) item.t = Date.now();
					onChange(data, data);
				});
			else close = connect(`${backend.replace(/^http/, 'ws')}/ws`, onChange);
			});
		});
		return () => {
			clearInterval(timer);
			close?.();
			map.remove();
		};
	});
</script>

<svelte:head><title>Little LAX</title></svelte:head>

<div class="map" bind:this={container}></div>

<style>
	:global(body) {
		margin: 0;
	}
	.map {
		position: fixed;
		inset: 0;
	}
</style>
