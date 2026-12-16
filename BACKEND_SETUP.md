# FXRHAN OSINT backend

This is the real server-side import/API service. GitHub Pages only hosts the frontend; this Worker runs the backend and stores imported rows in Cloudflare D1.

## Current support
- CSV: header-based import.
- JSON: array of objects, or an object containing a `data` array.
- SQL: common `CREATE TABLE` + `INSERT INTO ... VALUES (...)` dumps. Vendor-specific procedures, triggers, foreign keys, indexes, complex expressions and multi-dialect features are not migrated.
- SQLite binary, XML and ZIP: not yet supported by this importer.

Uploads are limited to 5 MB. Data stays in the private D1 database. API reads require the API key. Imports require the admin key. Never put either key in frontend JavaScript or commit secrets.

## Cloudflare setup
1. Create a Cloudflare D1 database named `fxrhan-osint-db`.
2. In Workers & Pages, create a Worker named `fxrhan-osint-api` and deploy `worker.js`.
3. Add a D1 binding named `DB` pointing to `fxrhan-osint-db`.
4. Add Worker secrets `ADMIN_KEY` and `API_KEY` (use two different long random values).
5. Set the Worker route/domain and test `/health`.

The Worker creates its metadata and rate-limit tables automatically on first request. Built-in D1 rate limits are 100 read requests/minute per IP and 5 imports/hour per IP. Add Cloudflare Access or authenticated admin login before sharing admin access. For deployment, set the D1 database ID in wrangler.toml, then run `npx wrangler deploy` from the repository folder after authenticating Wrangler with your Cloudflare account. Set secrets with `npx wrangler secret put ADMIN_KEY` and `npx wrangler secret put API_KEY` (use different long random values).

## Endpoints
- `GET /health` — service status.
- `POST /api/import` — multipart form field `file`, header `X-Admin-Key`.
- `GET /api/datasets` — requires `X-API-Key` or admin key.
- `GET /api/data/{dataset_id}` — list imported tables and columns.
- `GET /api/data/{dataset_id}/{table}` — read rows; supports `limit` (max 100) and `offset`.

All API endpoints except health require keys. This is a first backend milestone, not a claim of universal SQL compatibility.
