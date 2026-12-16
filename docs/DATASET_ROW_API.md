# Dataset Row API (CRUD)

All routes use the existing dataset-scoped API key in the `X-API-Key` header, or the admin key in `X-Admin-Key`. A key for one dataset cannot authorize another dataset.

Base URL: `https://YOUR-WORKER.workers.dev`

## Read

- `GET /api/data/{dataset_id}` — list tables and column metadata.
- `GET /api/data/{dataset_id}/{table}?limit=50&offset=0` — read up to 100 rows per request.

## Create

`POST /api/data/{dataset_id}/{table}`

Content-Type: application/json. Send one object. Keys must exactly match columns from the imported table; values must be strings, numbers, booleans, or null. Maximum body: 64 KiB.

```bash
curl -X POST "$BASE/api/data/$DATASET_ID/people" \
  -H "X-API-Key: $DATASET_KEY" -H "Content-Type: application/json" \
  -d '{"name":"Asha","city":"Kota"}'
```

Returns HTTP 201 and the SQLite row ID.

## Update

`PATCH /api/data/{dataset_id}/{table}/{rowid}`

Send a JSON object containing one or more known columns. The row ID is the SQLite rowid returned by create or visible in row results.

```bash
curl -X PATCH "$BASE/api/data/$DATASET_ID/people/1" \
  -H "X-API-Key: $DATASET_KEY" -H "Content-Type: application/json" \
  -d '{"city":"Jaipur"}'
```

## Delete

`DELETE /api/data/{dataset_id}/{table}/{rowid}`

```bash
curl -X DELETE "$BASE/api/data/$DATASET_ID/people/1" \
  -H "X-API-Key: $DATASET_KEY"
```

## Limits and safety

- Writes are limited to 60 requests per IP per minute; reads retain the existing 100-per-minute limit.
- JSON write bodies are limited to 64 KiB.
- Table and column names are resolved from server-side dataset metadata and identifier-validated; values use prepared-statement bindings.
- Unknown columns, non-scalar JSON values, invalid row IDs, and missing tables are rejected.
- Imported tables use SQLite rowids; do not treat rowids as permanent identifiers if you later rebuild/re-import a table.
- This is an initial CRUD API implementation. Run the deployment smoke tests and security review before using it with sensitive or production data.
