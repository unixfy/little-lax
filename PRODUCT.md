# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Three audiences, weighted equally:
- Curious visitors arriving from alexwang.net or a shared link who watch LAX live for a few minutes because it is delightful.
- Travelers checking how bad the airport and the roads around it are right now before leaving for a flight or a pickup.
- People leaving it open on a second monitor or TV as a living picture of the airport.

## Product Purpose
Little LAX is a live, small-scale model of Los Angeles International Airport and the district around it: aircraft on approach and on the airfield, ground vehicles, freeway and street traffic, and Metro trains at the nearby stations, all moving in real time. Success is someone watching longer than they meant to, and a traveler being able to tell at a glance whether the 405 and Century Boulevard are jammed.

## Positioning
It models the whole trip to the airport, not just the airfield. LAX's story is traffic, so the freeways, airport loop and Metro sit alongside the planes. The data is official where possible: Caltrans freeway detectors and cameras, LA Metro live train positions, and (pending) FAA SWIM surface and approach radar. Inspired by tinysfo.com, but it must not read as a reskin of it.

## Operating Context
A single full-screen live scene in a browser, desktop and phone equally. Visitors pan, zoom and tap things (a plane, a camera, a train) to learn more. No accounts, no settings, no history.

## Capabilities and Constraints
- Frontend: SvelteKit, prerendered, deployed to Cloudflare Workers. Map rendering: MapLibre GL with the repo's own OpenStreetMap GeoJSON; no third-party basemap tiles.
- Backend streams live state over one WebSocket: aircraft (position, heading, speed, altitude, callsign, ICAO type, registration, gate), airfield vehicles, freeway segment speeds (Caltrans), estimated street speeds, Caltrans cameras, and LA Metro C and K Line train positions.
- Street speeds are estimates derived from freeway detectors and speed limits, and must be labeled as estimated.
- Aircraft data is ADS-B (adsb.lol) until FAA SWIM access is approved.
- Camera stills load directly from Caltrans only when a visitor opens one.
- Undecided: whether the LAX Automated People Mover is shown.

## Brand Commitments
- Name: Little LAX.
- No em dashes anywhere in UI copy. Emojis kept to a minimum (ideally none).
- Must not look like a dashboard, a normal web map with markers, or a copy of tinySFO.
- Required credits: OpenStreetMap contributors, Caltrans, LA Metro, and adsb.lol while it is in use.

## Evidence on Hand
Live data only. There are no testimonials, metrics, or press, and none should be invented.

## Product Principles
- The scene is the interface: information is shown by things in the world (planes, cars, trains), not by panels.
- Honest about the data: estimates and stale sources are labeled.
- Calm enough to leave open for hours, rich enough to reward a close look.
