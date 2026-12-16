# FXRHAN OSINT backend

The frontend is hosted on GitHub Pages. The backend runs as a Cloudflare Worker and stores imported records in Cloudflare D1.

## Current import support

- CSV: header-based records.
- JSON: an array of objects, or an object containing a `data` array.
- SQL: a deliberately limited subset of `CREATE TABLE` and `INSERT INTO ... VALUES` using simple string, numeric and NULL values.

Not enabled yet: SQLite binary files, MySQL/PostgreSQL native connections, XML, ZIP extraction, encrypted database/archive decryption, stored procedures, triggers, indexes, foreign keys, vendor-specific SQL features and complex SQL expressions. The password field is intentionally not sent or accepted until a real format-specific decryption adapter exists.

Uploads are limited to 5 MB. Each imported dataset receives its own internal physical table names to prevent table-name collisions between uploads. Imports and key-management actions require an admin key. Every imported dataset receives its own random API key; only that key (or the admin key) can read that dataset. The key is returned once after import and only its SHA-256 hash is stored in D1. Import errors trigger cleanup of tables created by that upload, although this first milestone is not a substitute for tested backups and production database migrations.

## Cloudflare dashboard setup

1. Worker name: `fxrhan-osint-api`.
2. Open Worker > Settings > Bindings. Add a D1 database binding named exactly `DB` and select `fxrhan-osint-db`.
3. Open Worker > Edit Code. Replace the Hello World code with the complete contents of `worker.js` from this repository, then Deploy.
4. Open Worker > Settings > Variables and Secrets. Add this **Secret** value:
   - `ADMIN_KEY`: a long random secret used for imports and key management.
5. Do not paste the admin key into GitHub. Keep it in your password manager. Dataset API keys are generated automatically after import; save each key securely because it is shown only once.
6. Test the Worker URL ending in `/health`. Expected response includes `"ok":true`.

The Worker creates its metadata tables automatically. It also attempts a safe metadata-column migration for an earlier version of this project.

## Frontend connection

Open the GitHub Pages site and enter:
- Backend URL: the Worker URL, for example `https://fxrhan-osint-api.<your-subdomain>.workers.dev`.
- Admin key: the Worker secret `ADMIN_KEY`.
- API key: the Worker secret `API_KEY`.

The Worker CORS allowlist includes `https://f4rhan77.github.io`. If the Pages site is moved to another origin, update `ALLOWED_ORIGINS` in `worker.js` before using the browser frontend.

## Endpoints

- `GET /health` — health check; does not require secrets.
- `POST /api/import` — multipart field `file`, header `X-Admin-Key`.
- `GET /api/datasets` — admin key only (lists all datasets).
- `GET /api/data/{dataset_id}` — list tables and columns; requires that dataset's `X-API-Key` or admin key.
- `GET /api/data/{dataset_id}/{table}` — read rows; requires that dataset's `X-API-Key` or admin key; `limit` max 100 and `offset` supported.
- `POST /api/keys/rotate/{dataset_id}` — admin key required; invalidates the previous dataset key and returns a new key once.
- `POST /api/keys/revoke/{dataset_id}` — admin key required; disables dataset-key access. Admin access remains.

Rate limits are 5 imports/hour/IP and 100 reads/minute/IP, applied after authentication. Dataset API keys are scoped to one dataset, so a key for one import cannot read another dataset. Revoking a key blocks all non-admin reads for that dataset. This is an initial backend milestone, not universal SQL compatibility. Test with non-sensitive sample files before importing important data.
