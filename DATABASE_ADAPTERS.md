# FXRHAN OSINT — Universal Database Adapter Plan

## Goal
A modular reader/converter/API generator. "Universal" means a growing adapter system, not a claim that every proprietary database, encryption scheme, or SQL dialect can be decoded by one parser.

## Import pipeline
1. Identify the file from its extension AND file signature (never trust the extension alone).
2. Inspect metadata and estimate the source engine/dialect.
3. If encrypted/password-protected, identify the encryption/container format and request the matching password. Passwords are transient inputs: never write them to D1, logs, dataset metadata, GitHub, or API responses.
4. Parse with a format-specific adapter in an isolated import job.
5. Build a schema map and convert compatible types/constraints.
6. Validate row counts, columns, nullability, and sample records.
7. Import transactionally; on failure, roll back and return a useful error with statement/table context.
8. Generate private, key-protected, rate-limited REST endpoints and API documentation.

## Adapter coverage

### Initial adapter (current Worker milestone)
- CSV: basic header + rows.
- JSON: array of objects or {data:[...]}.
- SQL text: a limited subset of common CREATE TABLE and INSERT INTO ... VALUES statements.

### Planned adapters
- SQLite: SQLite database file reader (including schema, indexes and row data).
- MySQL / MariaDB: dump dialect adapter and, later, direct connection/import support.
- PostgreSQL: plain SQL dump adapter, then custom-format dump support.
- Microsoft SQL Server: BACPAC / schema-and-data export adapter; T-SQL dump support.
- Oracle: Data Pump / SQL*Plus export adapters.
- XML and JSON Lines: structured-document adapters.
- ZIP and other archives: safe archive inspection, then dispatch contained files to adapters.
- Encrypted databases/archives: format-specific decryption adapter. A password prompt alone cannot decrypt an unknown format.

## Password handling
- Ask only when the detected format actually requires a password.
- Show which format needs the password (for example, encrypted archive vs SQLCipher database).
- Send it only over HTTPS for that import request.
- Keep it in memory only; never persist or echo it. Clear the input after the request.
- Wrong-password and unsupported-encryption errors must be distinct.
- Never attempt to bypass encryption. The correct password/key is required.

## Conversion rules
- Preserve source values and record source types in the import report.
- Map types conservatively; do not silently discard unsupported constraints, indexes, triggers, stored procedures, views, or vendor-specific features.
- Return a conversion report with converted, skipped, and failed objects.
- Reject ambiguous or unsafe SQL rather than executing arbitrary dump statements.
- Use parameterized queries and strict identifier validation.

## Important current limitations
The deployed starter Worker currently handles only CSV, JSON, and a narrow subset of plain SQL text, with a 5 MB upload limit. It does not yet read SQLite binary files, encrypted files, ZIP contents, XML, or all vendor-specific SQL. The SQL parser is deliberately limited and must not be treated as a production-grade universal SQL engine. The UI's password field is a handoff point for future format-specific adapters; it does not itself unlock files until such an adapter is implemented.
