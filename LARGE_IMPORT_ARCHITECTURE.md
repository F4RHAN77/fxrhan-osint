# FXRHAN OSINT — Large Import Architecture

## Product target

Accept authorized database exports up to 10 GB, process them in restartable background jobs after the browser is closed, and expose one unified REST API over the imported dataset.

## Non-negotiable technical facts

1. A browser closing cannot stop a server-side job. The upload must first reach backend-controlled storage or a directly accessible source.
2. A job that must survive Worker restarts needs durable job state and a durable input spool. RAM-only processing cannot guarantee continuation.
3. If the generated API must return the imported records after conversion, those records must remain queryable somewhere. Deleting every copy immediately after conversion makes a persistent data API impossible.
4. Cloudflare D1 is not a 10 GB data store. The current D1 Free limits and per-database capacity make it unsuitable as the backing store for a 10 GB dataset.
5. Splitting a SQL dump into arbitrary 1 GB byte ranges is unsafe. Chunks must be created at statement/record boundaries, preserving transactions, table definitions, encodings and relationships.

## Recommended production design

- **Upload:** Browser uploads directly to a private R2 multipart object using short-lived, scoped upload authorization. Do not proxy a 10 GB body through a single Worker request.
- **Temporary source retention:** R2 object is encrypted/private and retained only while the job is active. Apply a lifecycle expiry as a safety net. Delete it after successful import or terminal failure.
- **Job orchestration:** Persist job metadata/checkpoints and enqueue work through Cloudflare Queues. A queue consumer processes bounded work units; retries are idempotent.
- **Parsing:** Stream the input. Detect format and charset. Parse SQL using statement boundaries, not arbitrary byte slicing. Produce per-table batches and maintain a manifest/checksum.
- **Query storage:** Use a database engine sized for the dataset (for example managed PostgreSQL/TiDB/ClickHouse depending on query patterns). D1 stores only control-plane metadata, not the 10 GB dataset.
- **Unified API:** One dataset API routes requests to table partitions/shards through a manifest. It exposes table listing, pagination, filtering, API-key auth, quotas and rate limits.
- **Cleanup:** On completion, remove the original upload and intermediate chunks. Keep only the queryable imported dataset and API metadata. If the user requires deleting the imported dataset too, the API must stop serving its records.
- **Browser closed:** Queue consumers continue independently of the browser. The UI can reconnect to a job-status endpoint later.

## Why 1 GB logical chunks are not guaranteed

A nominal 1 GB segment may contain a partial SQL statement, a single huge row, or a transaction spanning the boundary. The chunker should target up to 1 GB but cut only at safe parser boundaries. Actual chunks may be smaller or larger for correctness.

## Current repository state

The existing Worker is a synchronous importer that reads the whole uploaded file with `file.text()`, parses it in one request, and inserts rows into D1. The current D1 schema stores imported rows in D1. This is not a resumable/background 10 GB pipeline.

The 20 MB upload check is only a small-file cap; it does not make the importer capable of 10 GB. Do not advertise 10 GB support until the R2 multipart upload, queue consumer, durable checkpoints, external query storage, unified API and end-to-end tests are implemented and provisioned.

## Delivery phases

1. Provision private R2 bucket, queue + dead-letter queue, and external query database. Configure secrets and least-privilege bindings.
2. Add multipart upload authorization and job creation/status/cancel endpoints.
3. Add queue consumer, resumable parser checkpoints, statement-safe chunking and cleanup.
4. Add external database adapter and unified API routing.
5. Add frontend progress, reconnect/resume, remove-selection, cancel and delete-dataset controls.
6. Test with generated 20 MB, 100 MB, 1 GB and 10 GB fixtures, including worker restart, queue retry, malformed input, duplicate rows and cleanup verification.

## Security and privacy

Only import data the uploader owns or is authorized to process. Use short-lived upload URLs, per-dataset API keys, strict access controls, no raw dataset content in logs, retention limits and explicit dataset deletion. Do not put admin secrets in frontend code or browser local storage.
