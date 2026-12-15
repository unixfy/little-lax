---
name: Little LAX
description: A live model of LAX and its district, printed as one airline safety card plate.
colors:
  card-gray: "#d5dde2"
  navy: "#1f2a44"
  card-white: "#fbfaf6"
  safety-yellow: "#f2b705"
  signal-red: "#d6402b"
  navy-soft: "#4a5672"
  navy-shade: "#4a5670"
  tree-green: "#8db08f"
  palm-green: "#6f8f6b"
  grass-tint: "#c9d6c9"
  water-tint: "#b4c3d3"
  sand-tint: "#e6dcb9"
  freeway-gray: "#9da8b0"
  street-gray: "#c4ccd1"
  street-gray-close: "#a7b1b8"
  taxiway-gray: "#b9c3c9"
  apron-gray: "#c6cfd5"
  wall-tint: "#c5ccd6"
  deck-gray: "#b3bbc1"
  column-gray: "#98a2a9"
  plant-gray: "#dcdfdd"
  car-gray-light: "#c3c9cf"
  car-gray-dark: "#7d8796"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 800
    letterSpacing: "0.06em"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.15
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.82rem"
    fontWeight: 400
    lineHeight: 1.35
  sub:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 400
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 800
    letterSpacing: "0.04em"
  field-label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.65rem"
    fontWeight: 800
    letterSpacing: "0.06em"
  caption:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.68rem"
    fontWeight: 400
  map-name:
    fontFamily: "Archivo, sans-serif"
    fontSize: "12px"
    fontWeight: 600
  map-numeral:
    fontFamily: "Archivo, sans-serif"
    fontSize: "10px"
    fontWeight: 800
  map-shield:
    fontFamily: "Archivo, sans-serif"
    fontSize: "11px"
    fontWeight: 800
  map-gate:
    fontFamily: "Archivo, sans-serif"
    fontSize: "9px"
    fontWeight: 700
  runway-designator:
    fontFamily: "Archivo, sans-serif"
    fontSize: "25px"
    fontWeight: 700
rounded:
  none: "0px"
  pictogram: "2px"
  circle: "50%"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  header-band:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.card-white}"
    typography: "{typography.display}"
    rounded: "{rounded.none}"
    padding: "8px 14px 8px 10px"
  status-chip:
    backgroundColor: "{colors.safety-yellow}"
    textColor: "{colors.navy}"
    rounded: "{rounded.none}"
    padding: "2px 7px"
  status-chip-off:
    backgroundColor: "transparent"
    textColor: "{colors.card-white}"
  legend-card:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.navy}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    width: "min(330px, calc(100vw - 24px))"
  legend-summary:
    backgroundColor: "{colors.safety-yellow}"
    textColor: "{colors.navy}"
    typography: "{typography.label}"
    padding: "8px 12px"
  selection-card:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.navy}"
    rounded: "{rounded.none}"
    padding: "14px 16px 16px"
    width: "300px"
  step-numeral:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.circle}"
    size: "20px"
  card-numeral:
    backgroundColor: "{colors.signal-red}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.circle}"
    height: "22px"
  loader:
    backgroundColor: "{colors.card-gray}"
    textColor: "{colors.navy}"
---

# Design System: Little LAX

## Overview

**Creative North Star: "The Safety Card Plate"**

The whole district, from the runways to the 405/105 interchange and the Metro stations, is drawn as one printed plate from an airline safety card. Every machine is drawn in its exact shape (aircraft from real length, span and engine layout; trains one block per car; freeway traffic one car per lane at detector density) and explained by pictures and numbers, never by panels. The page is the card: a coated gray ground, navy line work, card-white fills, and a small set of reserved spot inks.

It is a print, not a screen. Fills sit slightly off-register from their navy outlines, numbering is a circled navy numeral, and the edge of the data is a dashed trim line like a cut mark. Close up, the card gains an added muted green for trees and grass, the Pacific prints in a ruled water texture, and buildings stand as flat pale navy walls under card-white roof caps with thin navy parapet keylines. It refuses the dark flight-tracker map with glowing dots, the dashboard, the ordinary web map with pins, and any echo of tinySFO.

**Key Characteristics:**
- Four printing inks plus card stock; every spot ink has one reserved meaning.
- Measured things print solid; estimated things print dashed.
- Off-register fills, navy keylines, circled numerals: the print devices, used everywhere the card draws.
- Square card-stock panels with 2px navy borders; circles only for numerals.
- Flat walls and lighting: no soft shading on the scene itself.

## Colors

A four-ink safety card on coated gray stock: navy line, card white, safety yellow and signal red, with neutral tints mixed from navy and gray for surfaces.

### Primary
- **Navy** (#1f2a44): all line work and lettering. Outlines of aircraft, trains, airfield tiles and close-up cars; runways; rail; freeway edges; the header band; circled numerals; freeway shields; parapet keylines; the data trim line; card borders; `theme-color`.
- **Card White** (#fbfaf6): the fill of anything printed as an object. Aircraft, buildings' roofs, sidewalks, runway paint and designators, station plates, the legend and selection cards, lettering reversed out of navy.

### Secondary
- **Safety Yellow** (#f2b705): trains, taxi centre lines, hold-short bars, gate lead-ins, street centre lines and the freeway median edge line close up. In the interface: the legend summary strip, the Live chip, text selection, and the off-register pass of the card's aircraft art and the favicon.
- **Signal Red** (#d6402b): congestion and the selected thing. The jam edge on freeways under 30 mph, dashed estimated street jams, the selected aircraft, train or camera, the selection card's numeral, and the keyboard focus ring.

### Tertiary (provisional)
- **Tree Green** (#8db08f) and **Palm Green** (#6f8f6b): tree crowns and palm heads, from zoom 14.5. The one ink added to the card's set. Provisional: added by the builder and pending the owner's confirmation.
- **Grass Tint** (#c9d6c9): the hatched grass texture under navy hairlines.

### Neutral
- **Card Gray** (#d5dde2): the ground, the loader, the card art panels, rail ties.
- **Navy Soft** (#4a5672): secondary text (sub lines, field labels, credits). **Navy Shade** (#4a5670) is its canvas twin: car side walls and tree trunks.
- **Water Tint** (#b4c3d3) and **Sand Tint** (#e6dcb9): ocean and beach textures, ruled or stippled in navy at low alpha.
- **Surface grays**, all mixed toward card gray: freeway (#9da8b0), streets (#c4ccd1, deepening to #a7b1b8 at zoom 16), taxiways (#b9c3c9), aprons (#c6cfd5), parking (#c4ccd1 with card-white stall ticks).
- **Structure tints**: building walls and jet bridges (#c5ccd6), freeway decks (#b3bbc1), columns (#98a2a9), rooftop plant (#dcdfdd); roofs vary among #fbfaf6, #f2f2ee and #e8ebec by position.
- **Vehicle grays**: car bodies draw from card white, #c3c9cf, #7d8796 and navy.

### Named Rules
**The Reserved Ink Rule.** Red means congestion or selection, yellow means trains and airfield paint. No vehicle, building or decoration ever prints in red or yellow; car and parked-car palettes are limited to white, two grays and navy.

**The Sewing Pattern Rule.** Measured data prints solid; estimated data prints dashed. Caltrans freeway jams are a solid red edge; street jams worked out from detectors are a dashed red line (2 by 1.5); where the data ends, the trim is a dashed navy line.

## Typography

**Display, Body and Map Fonts:** Archivo (self-hosted variable woff2, weights 100 to 900, `system-ui, sans-serif` fallback). One hard grotesque for everything, set heavy (800) for anything printed as a label and with tabular numerals on the root so changing figures do not jitter.

### Hierarchy
- **Display** (800, 1.05rem, 0.06em, uppercase): the name in the header band only.
- **Headline** (800, 1.25rem, 1.15, balanced wrap): the selection card's subject (airline, line, camera name).
- **Title** (600, 1rem): the card's phase line ("Number 2 to land", "Parked at gate 41").
- **Body** (400, 0.82rem, 1.35): legend explanations, with the subject in bold.
- **Sub** (400, 0.8rem, Navy Soft): callsign and type, band strapline (0.75rem, hidden on phones).
- **Label** (800, 0.75rem, 0.04em, uppercase): the legend summary; the Live chip uses 0.7rem and 0.08em.
- **Field Label** (800, 0.65rem, 0.06em, uppercase, Navy Soft): data field names in the card's `dl`.
- **Caption** (400, 0.68rem, Navy Soft): credits.
- **On the map** (canvas, px): station names 600 12px; circled numerals and line letters 800 10px; freeway shields 800 11px; gate numerals 700 9px; runway designators 700 25px, painted flat in perspective at about 18 m tall.

## Layout

One full-bleed pitched scene (`position: fixed; inset: 0`) with three pieces of card furniture floating on it at a 12px inset: header band top left, legend card bottom left, selection card top right (56px from the right, clear of the zoom control). One breakpoint at 720px: below it the strapline drops, the legend starts folded, and the selection card becomes a bottom sheet with only a top border. Spacing works in 4, 8, 12 and 16px steps.

The camera is part of the layout. Desktop opens at zoom 13.3, pitch 48, bearing -12, centred on [-118.397, 33.943]; phones open at zoom 12.7, pitch 40, centred east on [-118.383, 33.946] so the 405 and its shield stay in frame. Zoom runs 11.5 to 18.5 inside fixed bounds, and the camera lives in the URL hash.

### Zoom thresholds
The scene adds detail in fixed steps. `DECKS_FROM` (16) in `scene.ts` is the hinge.
- **12.5:** line badges beside trains.
- **13:** station plates.
- **14:** runway designators and FAA runway paint replace the dashed runway centre line; service roads.
- **14.5:** taxi centre lines, trees, roof caps.
- **15:** sidewalks, parked cars, rooftop plant, jet bridges, parapets, yellow airfield paint (hold-shorts, lead-ins).
- **15.5:** gate dots.
- **16 (`DECKS_FROM`):** flat freeway lines, overpass shadows and dashed street jams give way to 3D decks with columns, barrier walls, Caltrans lane paint and yellow street centre lines; traffic rides on the decks and hides under overpasses.
- **16.3:** circled gate numerals.
- **Lane width 2.6px or more (about 16.5):** cars get navy outlines, side walls, windshields and street traffic.

## Elevation & Depth

The scene is lit from nearly overhead (intensity 0.3) with `fill-extrusion-vertical-gradient: false`, so walls print as one flat tint and never as a soft gradient. Height is shown by structure: extruded buildings, decks on columns, aircraft lifted by altitude above a navy shadow at 16% alpha.

### Shadow Vocabulary
- **Band** (`0 6px 18px rgb(31 42 68 / 0.25)`): the header band.
- **Legend** (`0 6px 18px rgb(31 42 68 / 0.18)`): the legend card.
- **Card** (`0 10px 28px rgb(31 42 68 / 0.25)`): the selection card, the topmost sheet.
- **Overpass** (navy 0.18, blur 2, translate 3 by 4): lifts bridge freeway lines below zoom 16.
- **Aircraft ground shadow** (`rgba(31,42,68,0.16)` silhouette): under any airborne plane.

### Named Rules
**The Off-Register Rule.** Fills print a hair off their navy keyline, never on it: aircraft fills by 0.9 by 0.7px, train fills by 0.8 by 0.6px, roof caps by 2 by -2px, the card art's yellow pass by 2 by 1.5px, the favicon's yellow pass by 0.6 by 0.5. The outline stays true; the fill moves.

## Shapes

Card stock is square: panels, chips, the zoom control and the sheet all have 0 radius and 2px navy borders (the card's `dl` and the bottom sheet use a 2px navy rule). Circles are reserved for numbering: legend steps, arrival numbers, line letters, gate numerals, station dots. The camera pictogram is the one 2px rounded rectangle. Freeway shields are navy shields with curved lower sides and card-white numerals.

## Components

### Header Band
A navy plate like the top strip of a safety card. Favicon mark (28px), the name in Display, a strapline in Sub at 0.85 opacity, and a status chip. Padding 8px 14px 8px 10px, gap 10px, no border.

### Status Chip
Live: safety yellow with navy Label text. Connecting: transparent with a 1px card-white outline. Square.

### Legend Card ("How to read this card")
A folded card: `<details>` with a safety-yellow summary strip, 2px navy border, card-white body, max 330px. Four numbered rows (22px numeral column, 46px picture column, text) each pairing a small drawn example with one sentence, then the credits. Open by default on desktop, folded on phones.

### Selection Card and Bottom Sheet
Opens when a plane, train or camera is tapped (24px hit radius). 300px card-white panel, 2px navy border, slides in 24px from the right over 320ms (`cubic-bezier(0.16, 1, 0.3, 1)`); below 720px it rises from the bottom edge as a full-width sheet. Contents by kind: aircraft art drawn from the same silhouette as the map on a card-gray panel (150px, 120px on phones) with a yellow off-register pass; trains as a row of yellow blocks; cameras as a 4:3 Caltrans still. Then Headline, Sub, the phase line with a red circled numeral, and a three-column `dl` under a 2px navy rule. Close is a 30px square navy cross that fills card gray on hover.

### Circled Numerals and Line Badges
Navy disc, card-white 800 lettering. On the map: 8px radius for arrival order and Metro line letters (C, K), placed so they never sit on a station name; gate numerals grow with the label. In the legend: 20px steps. Inside the selection card the numeral prints red, because the card is the selected thing.

### Station Plates
A 5px card-white dot with a 2px navy ring, and a card-white rectangle with a 1px navy keyline holding the name in 600 12px navy. Plates print on the side away from freeways and line badges and skip any name that would overlap another.

### Freeway Shields
Navy shield, card-white 800 11px route number, one each for the 405 and 105 at the midpoint of the longest carriageway.

### Loader
Full card-gray screen: a navy runway with rolling card-white centre dashes and a card-white plane that takes off over 2.4s, with "**Little LAX** is loading the airport". All loader and card motion stops under `prefers-reduced-motion`.

## Do's and Don'ts

### Do:
- **Do** take every color from the ink set: `INK` in `scene.ts` and the matching `--ground`, `--navy`, `--white`, `--yellow`, `--red` on `:root`.
- **Do** draw new machines from real dimensions, card-white filled with a navy keyline, fill offset off-register.
- **Do** print measured data solid and estimates dashed, and say "estimated" in words where the legend explains it.
- **Do** number things with the circled navy numeral (800 weight, card-white text) and nothing else.
- **Do** add close-up detail behind a zoom threshold from the list above, keyed to `DECKS_FROM` when it belongs to the freeway structure.
- **Do** keep panels square with a 2px navy border and card-white ground.
- **Do** keep walls flat (`fill-extrusion-vertical-gradient: false`) and roofs as card-white caps.
- **Do** keep the 12px edge inset and the 720px breakpoint for any new card furniture.

### Don't:
- **Don't** use red or yellow for anything but their reserved meanings; no red or yellow cars, buildings or decoration.
- **Don't** add a fifth spot ink. Tree green is the single exception, and it is provisional.
- **Don't** explain the scene with a panel, stat tile or chart when a drawn thing can carry it.
- **Don't** use a dark basemap, glowing dots, or map pins.
- **Don't** round card corners or use circles for anything but numerals and station dots.
- **Don't** soft-shade walls or add gradients to the scene.
- **Don't** let a label sit over traffic or another label; place it on the clear side or skip it.
- **Don't** use em dashes in UI copy.
