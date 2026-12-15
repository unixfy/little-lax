# Little LAX

A live, small-scale model of LAX: aircraft, airfield vehicles, freeway speeds, estimated street speeds and Caltrans cameras.

- `backend/`: Node app (Docker). Polls the data sources, keeps live state in memory, and streams it to browsers over a WebSocket at `/ws`. It also serves the map GeoJSON at `/geo/*` and per-source freshness at `/health`.
- `frontend/`: SvelteKit app for Cloudflare Workers. Its only setting is `PUBLIC_BACKEND_URL`.

## Run locally

Requires Node 24+.

```sh
npm run setup   # once: installs both apps, creates frontend/.env
npm run dev     # backend on :8080 and frontend on http://localhost:5173, Ctrl-C stops both
```

In dev the frontend proxies `/geo` and `/ws` to the backend, so only port 5173 needs to be reachable (works behind cloud port forwarding on `*.coder.unixfy.net`). Both reload on save. Open http://localhost:5173/?fixture to see every layer with fake data and no backend.

`npm test` in `backend/` runs the tests. `npm run osm` refetches the OpenStreetMap extract into `backend/data/` (by hand, rarely).

## Deploy

Backend (any Docker host; put TLS in front so the frontend can use `wss://`). Every push to `main` that touches `backend/` builds and pushes `ghcr.io/unixfy/little-lax-backend:latest` (plus a `sha-<commit>` tag) via `.github/workflows/backend-image.yml`.

```sh
docker run -d --restart unless-stopped -p 8080:8080 --env-file backend/.env ghcr.io/unixfy/little-lax-backend:latest
```

Frontend (Cloudflare Workers):

```sh
cd frontend
PUBLIC_BACKEND_URL=https://your-backend.example.com npm run deploy   # needs `npx wrangler login` once
```
