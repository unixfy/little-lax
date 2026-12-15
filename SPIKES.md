# Verification spikes (2026-12-15)

## 4. Caltrans D7 ATMS: live, building on it
- `https://cwwp2.dot.ca.gov/data/d7/atms/webupdate.txt` updates every minute (Last-Modified was under a minute old). The docs page calls it "deprecated", but it is still served.
- Format (from https://cwwp2.dot.ca.gov/documentation/atms/webmap-readme-d3.txt): `VDS <id> <colorCode> <speedMph> <volumePer30s> <pctGoodLanes>`. A row of zeros means no data.
- Station locations come from the companion file `https://cwwp2.dot.ca.gov/data/d7/atms/webinit.txt`: `VDS <id> <name...> <route> <dir> <postmile> <x> <y> <lon> <lat> <absPostmile>`.
  - The names contain spaces, so parse from the end of each line.
  - lon/lat have only 2 decimals (about 1 km), and some rows have a wrong lat (for example 767541 at 34.72). We use the State Plane x/y instead: CA Zone 5, NAD83, in thousands of US feet, converted with an inverse Lambert projection.
- About 18 stations on the 405 and 105 fall inside the LAX box.

## 5. Caltrans CCTV: link stills directly, with credit
- JSON: `https://cwwp2.dot.ca.gov/data/d7/cctv/cctvStatusD07.json`.
  - Location: `data[].cctv.location.{latitude,longitude,route}`.
  - Image: `data[].cctv.imageData.static.currentImageURL`.
- The JSON has no time the image was taken. `recordTimestamp` is when the record was last changed, so the UI shows the time the viewer loaded the still.
- Conditions of Use (https://dot.ca.gov/conditions-of-use): site content is "in general ... considered in the public domain", but some copyrighted material "may require additional permissions". The CCTV page says "There is no charge for the use for this data" and prohibits usage that "risks degrading the availability" of the service.
- Decision: no proxy and no storage. The browser loads the still from Caltrans only when someone clicks a pin. Credit: "Camera images: Caltrans".

## 6. TomTom: dropped (Alex decision). Street speeds are estimated instead.

## 1, 2, 3, 7. FAA SWIM: partly answered; the rest needs SWIFT/NSRR access
- 1, coverage: the FAA STDDS page links "STDDS Site Data Availability.xls" on nsrr.faa.gov, but the download failed with an HTTP/2 error. Check it once the account exists. STDDS is at 38 TRACONs; SCT is one of the largest, so coverage is very likely but not confirmed.
- 2, TAIS origin/destination: not confirmed. The message is `TATrackAndFlightPlan`, and the field list is behind an NSRR login.
- 3, Mode S address: **yes for SMES** (`flightId.acAddress`, per NASA ATD-2 https://aviationsystems.arc.nasa.gov/atd2-industry-workshop/fuser/STDDS-SMES-Mapping_85328228.html). TAIS is not confirmed.
- 7, faa-swim-consumer: on npm (0.1.3, last change 2025-04). It cannot be tested without credentials.

## LA Metro trains (added 2026-12-15)
- `wss://api.metro.net/ws/LACMTA_Rail/vehicle_positions/803,807` streams live C (803) and K (807) Line positions with no key. The REST trip endpoints returned empty arrays.
- Each vehicle id lists the car numbers in the consist (`1188-1196`), so the number of cars is known.
- I found no published terms on api.metro.net. The UI credits LA Metro. Worth confirming with Metro before a public launch.
