# FXRHAN OSINT — Database Adapter and Output Plan

## Product model

FXRHAN OSINT converts a user's database into a downloadable, self-hostable API project. The user hosts the generated API and its database independently. FXRHAN is responsible for upload orchestration, conversion, validation, packaging, and temporary artifact delivery—not permanent hosting of the user's generated API.

## V1 decisions

### Input formats, in priority order

1. SQLite database files
2. MySQL / MariaDB dumps
3. PostgreSQL dumps
4. JSON
5. CSV

### Output database targets

- SQLite
- PostgreSQL

The user can choose either output target when generating the package. Support is not implemented merely because it is listed here; each adapter must pass its own compatibility and data-integrity tests before being marked available.

## Planned architecture

1. Browser requests a short-lived upload session from the control Worker.
2. Browser uploads file parts directly to Cloudflare R2 using scoped multipart-upload authorization.
3. Control Worker records job metadata in D1 and enqueues a job identifier.
4. A separate conversion runtime downloads/streams the source object and runs an isolated format-specific adapter.
5. Adapter extracts schema and data, maps compatible types/constraints, and records unsupported features.
6. Conversion validates row counts, schema, checksums where applicable, and representative values.
7. Package generator creates API source, database output, Docker configuration, environment template, OpenAPI documentation, deployment guide, and conversion report.
8. Package is stored temporarily in R2 and made available through an expiring download link.
9. Source files and artifacts are deleted according to an explicit retention policy.

Queue messages must contain references and metadata only—not database file contents.

## Adapter coverage and caveats

### SQLite
Read the SQLite file directly using a mature SQLite library in the isolated conversion runtime. Preserve tables, supported indexes, constraints, and values. Explicitly report unsupported virtual tables, extensions, custom collations, or other engine-specific features.

### MySQL / MariaDB
Start with documented dump dialects and explicit statement support. Do not claim full compatibility with arbitrary dumps. Stored procedures, triggers, events, views, spatial types, and vendor-specific features require separate handling.

### PostgreSQL
Start with plain SQL dumps and a deliberately defined supported subset. PostgreSQL custom-format dumps require the appropriate native tooling and are a separate adapter milestone. Preserve or report schemas, sequences, indexes, constraints, enums, arrays, JSON/JSONB, and extensions according to tested support.

### JSON and CSV
Support streaming parsers for large files. Define deterministic table/column inference and provide a preview/override step for ambiguous structures. Avoid loading multi-gigabyte inputs fully into memory.

## Output generation

The generator will support:
- SQLite-backed API packages.
- PostgreSQL-backed API packages.
- A documented REST interface with pagination and filtering.
- API-key authentication and configurable rate limits.
- Dockerfile and Docker Compose configuration.
- `.env.example` only; never include real secrets.
- OpenAPI specification, deployment instructions, and a conversion report.

## Security and correctness rules

- Verify file signatures; do not trust filename extensions.
- Treat all uploaded files as untrusted.
- Never execute arbitrary SQL from an uploaded dump.
- Run parsers in isolated, resource-limited jobs.
- Keep passwords transient and never log or persist them.
- Do not silently discard unsupported database features or values.
- Validate source and output row counts and representative records.
- Use per-user authorization for jobs and download artifacts.
- Expire temporary source files and generated packages.
- Make cleanup and deletion observable and testable.

## Delivery phases

1. Stabilize current Worker, documentation, and tests.
2. Add R2 multipart upload and upload-session lifecycle.
3. Add D1 job metadata and Queue-based processing orchestration.
4. Build isolated conversion runtime and V1 adapters.
5. Generate SQLite/PostgreSQL self-hostable API packages.
6. Build dashboard, progress, reports, and downloads.
7. Load, security, recovery, and data-integrity testing.

## Implemented status

Phase 1 is foundation stabilization only. R2, Queues, heavy conversion, all V1 adapters, and API package generation remain planned until their implementation and tests are merged.
