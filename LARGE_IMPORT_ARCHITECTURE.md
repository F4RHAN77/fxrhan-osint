# FXRHAN OSINT — Database-to-API Generator (No Hosting)

## Product definition

FXRHAN OSINT is an API GENERATOR, not an API hosting provider. The user uploads an authorized database export; the platform converts it into a deployable API project and gives the user the generated project/package. The user chooses where to host/deploy it. FXRHAN OSINT must not require a permanent hosted copy of the user's database.

## User requirements

- Accept database exports targeting up to 10 GB.
- Split work into safe logical chunks (up to about 1 GB each where format permits).
- Continue processing in backend jobs if the browser is closed.
- Show progress, allow reconnect/resume, retry failed chunks and report errors.
- Generate one unified REST API project across all chunks/tables.
- Deliver the generated API project to the user (download/export).
- Remove the original upload and temporary processing artifacts automatically after successful export or terminal failure.
- Do not host the user's generated API or operate its production database.

## Important design distinction

The generated API needs access to the converted data when the user deploys it. Therefore the export must include the data in a deployable form (for example, a database file plus API source, or API source plus a reproducible import bundle/script). The generator can delete its temporary server-side copies after the user has received the export. If the user deploys only API source without its data or a configured database connection, the API cannot return the uploaded records.

## Recommended pipeline

1. **Multipart upload:** Upload directly to private temporary object storage using short-lived scoped upload authorization. Do not send a 10 GB body through one Worker request.
2. **Durable background job:** Store job state/checkpoints and enqueue bounded work using a queue. Processing must continue independently of the browser.
3. **Safe parsing/chunking:** Stream the source and split at SQL statement/record boundaries, not arbitrary byte offsets. Preserve table definitions, transactions, encoding and relationships. Aim for chunks up to 1 GB, but allow smaller/larger boundaries where correctness requires.
4. **Conversion workspace:** Process chunks in bounded temporary storage/workspace. Avoid loading the entire file into Worker memory. Use format-specific adapters.
5. **API project generation:** Build one project with unified routes, table metadata, pagination, filtering, API-key middleware/configuration, and a data payload or reproducible data-import bundle.
6. **Export delivery:** Provide a downloadable archive or multipart export for large outputs, with checksum and resumable download. Confirm export is available before cleanup.
7. **Automatic cleanup:** Delete the original upload, intermediate chunks, temporary database/workspace and server-side export copy after successful delivery/expiry. Keep only minimal job status metadata for a short retention window, without raw database contents.
8. **User deployment:** User downloads the generated project and hosts it on their own chosen infrastructure. Hosting, uptime, production storage, and runtime costs are the user's responsibility, not FXRHAN OSINT's.

## Formats

Implement and test separate adapters for MySQL/MariaDB SQL, SQLite, CSV, JSON and XML. Do not claim format support until fixtures covering schema, data types, indexes, foreign keys, encodings and edge cases pass. Unsupported SQL statements must be reported clearly, not silently discarded.

## Why arbitrary 1 GB splitting is unsafe

A byte-range boundary can split an SQL statement, quoted string, multi-row INSERT, transaction or encoded character. The chunker must understand the source format and cut at safe logical boundaries. A nominal 10 GB file may produce more or fewer than ten chunks.

## Runtime and limits

Cloudflare Workers/D1 alone are not a suitable 10 GB conversion workspace. D1 must not be treated as a 10 GB backing database. The implementation needs suitable temporary object storage, durable queue/job orchestration, and a bounded processing environment capable of large-file streaming. These services may have costs and quotas; do not promise unlimited free 10 GB processing. The product does not host the final API, but temporary processing infrastructure is still required to generate the export.

## Current repository state

The current Worker is a synchronous small-file importer that calls `file.text()` and inserts records into D1; it has a 20 MB upload cap. It is not a 10 GB background API generator. Do not advertise 10 GB support until multipart upload, durable jobs, streaming adapters, project packaging, resumable export, cleanup, and end-to-end tests are implemented.

## Delivery phases

1. Add private temporary multipart upload and job create/status/cancel endpoints.
2. Add durable queue consumers, checkpoints, retries and progress.
3. Implement streaming, format-aware adapters and safe chunking.
4. Generate a unified deployable API project plus data/import bundle.
5. Add resumable export/download and automatic temporary cleanup.
6. Add frontend progress, reconnect, remove-selection, cancel and download controls.
7. Test 20 MB, 100 MB, 1 GB and 10 GB fixtures; verify browser-close continuation, worker restart recovery, export integrity, API responses after user deployment, and cleanup.

## Security

Only process data the uploader owns or is authorized to process. Use scoped upload URLs, protect admin secrets, keep raw database contents out of logs, use short retention, provide explicit job cancellation and cleanup, and include secure API-key configuration in generated projects. Never put admin secrets into frontend code or generated public bundles.
