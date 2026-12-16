# FXRHAN OSINT — Backend Setup

## Current status (Phase 1)

This repository currently contains a prototype control API. It is **not yet** the 1–2 GB database conversion service described in the product roadmap.

The current Worker:
- Uses Cloudflare D1 for metadata and the legacy small-file importer.
- Supports CSV, JSON arrays / `{ "data": [...] }`, and a restricted SQL subset.
- Accepts legacy uploads up to 20 MiB through `POST /api/import`.
- Does not yet support R2 multipart uploads, background conversion jobs, SQLite file parsing, or generated self-hostable API packages.

Do not upload large or sensitive production databases to the legacy importer.

## Required configuration

In Cloudflare Dashboard → Workers & Pages → `fxrhan-osint-api` → Settings → Variables and Secrets:

1. Add `ADMIN_KEY` as a **Secret**.
2. Use a long, randomly generated value.
3. Never put this value in frontend code, Git, screenshots, or logs.

The health endpoint reports only whether the secret is configured; it never returns the secret:

```http
GET /health
```

Expected fields include `database`, `admin_key_set`, `object_storage_configured`, and `conversion_queue_configured`. The last two remain false until the later R2/Queue phase is configured.

## Current API routes

All admin operations use `X-Admin-Key`. Dataset reads use the dataset-specific `X-API-Key` returned once by a successful import, or the admin key.

| Method | Route | Access |
|---|---|---|
| GET | `/health` | Public configuration status |
| GET | `/` | Public service metadata |
| POST | `/api/import` | Admin; legacy upload, maximum 20 MiB |
| GET | `/api/datasets` | Admin |
| GET | `/api/data/{dataset-id}` | Dataset key or admin |
| GET | `/api/data/{dataset-id}/{table}` | Dataset key or admin |
| POST | `/api/keys/rotate/{dataset-id}` | Admin |
| POST | `/api/keys/revoke/{dataset-id}` | Admin |

For table reads, pagination uses `limit` and `offset` (not `page`). Maximum `limit` is 100.

Example:

```bash
curl -H "X-Admin-Key: $ADMIN_KEY" \
  https://fxrhan-osint-api.pagalkudi14447-6d9.workers.dev/api/datasets
```

Example dataset read:

```bash
curl -H "X-API-Key: $DATASET_API_KEY" \
  "https://fxrhan-osint-api.pagalkudi14447-6d9.workers.dev/api/data/DATASET_UUID/TABLE_NAME?limit=50&offset=0"
```

## Current legacy import limits

- CSV: one header row and data rows.
- JSON: array of objects or an object containing a `data` array.
- SQL: limited `CREATE TABLE` and `INSERT INTO ... VALUES` subset, plus selected dump setup/lock statements.
- Maximum file size: 20 MiB.
- Data is written into D1 tables. This is not the future large-file conversion architecture.
- SQLite database files, PostgreSQL dumps, full MySQL/MariaDB dump compatibility, XML, ZIP, and encrypted formats are not enabled by this Worker.

The SQL importer is intentionally restrictive. It is not a general SQL execution engine.

## Development and tests

Requires Node.js 20 or later.

```bash
npm test
```

Deploy only after tests pass and Cloudflare bindings/secrets have been checked:

```bash
npx wrangler deploy
```

Do not add production secrets or database files to the repository.
