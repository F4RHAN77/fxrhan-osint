# Phase 0 Repository Audit

Date: 2026-12-16
Branch: platform/phase-0-audit
Scope: read-only audit of the existing default-branch files. No production code changed.

## Existing architecture

- Static frontend: `index.html`, deployed with GitHub Pages.
- Backend: Cloudflare Worker, `worker.js`.
- Storage: Cloudflare D1 binding `DB`, database `fxrhan-osint-db`.
- Configuration: `wrangler.toml`.
- Existing documentation: `BACKEND_SETUP.md`, `DATABASE_ADAPTERS.md`.

## Existing capabilities confirmed in source

- CSV import (header-based).
- JSON import (array of objects or `data` array).
- Restricted plain SQL import (limited CREATE TABLE and INSERT VALUES).
- Dataset-specific random API key; SHA-256 hash stored in D1.
- Admin-only import, dataset listing, API-key rotation and revocation.
- Dataset-scoped GET endpoints for table listing and paginated row reads.
- Basic IP-based rate checks.
- CORS allowlist includes the current GitHub Pages origin and local development origins.
- Import upload limit is 5 MiB.

## Confirmed gaps

- No POST/PUT/PATCH/DELETE data CRUD endpoints.
- No user/tenant/role management beyond one admin secret and per-dataset read keys.
- No SQLite binary, XML, ZIP, encrypted archive, PostgreSQL or MySQL native importer.
- No complete OpenAPI document generation.
- No persistent audit-event log.
- No automated test suite visible in the repository.
- No documented backup/restore workflow.

## Security and reliability risks to address before production

1. `/api/datasets` and data reads authorize admin or dataset key as designed, but the admin secret is a broad superuser credential. Keep it server-side and never expose it in public client code or logs.
2. Import SQL is parsed with regular expressions and a small custom parser. It is not a general SQL parser; reject unsupported statements and test malformed/hostile inputs. Do not expand it by executing arbitrary SQL.
3. `rateCheck` performs read-then-write operations; concurrent requests may exceed the intended cap. Consider platform-native rate limiting or an atomic design.
4. CSV header normalization can produce collisions; validate uniqueness after normalization (already attempted) and test edge cases.
5. D1 import batches and cleanup are not a proven all-or-nothing transaction. Test partial failure and cleanup.
6. Import limits currently cap file bytes but do not impose explicit row/column/total-cell limits. Add bounded parsing to protect memory and D1 operation budgets.
7. Error handler returns exception messages to clients. Use safe client errors and server-side diagnostic logging without secrets.
8. CORS is not authentication. Continue enforcing authorization on every route and reject untrusted origins as appropriate.
9. Dataset key is returned once; ensure frontend does not persist it unintentionally and give users a safe export/copy flow.
10. Validate dataset ID and metadata consistency; ensure a dataset key cannot access another dataset (negative tests).

## Recommended implementation sequence

### Phase 1 — Safety baseline
- Add tests for auth, dataset isolation, key rotation/revocation, import rejection, SQL parser boundaries, rate limits and pagination.
- Add request size, row, column and cell limits.
- Improve safe error responses and operational logging.
- Verify D1 cleanup behavior on injected failures.

### Phase 2 — CRUD
- Add POST, PATCH/PUT and DELETE only after defining the public API contract.
- Require dataset key for the target dataset on every method.
- Validate table/column names against stored schema metadata.
- Parameterize all values; never accept raw SQL from API clients.
- Add pagination and bounded request bodies.

### Phase 3 — Audit and docs
- Add structured audit events without storing raw secrets or sensitive row contents.
- Publish OpenAPI 3.1 for implemented endpoints.
- Document key handling, quotas, backup/restore and deployment.

### Phase 4 — Import adapters
- Keep each format adapter isolated.
- Prioritize SQLite read-only inspection/import, then robust CSV/JSON and SQL dump adapters.
- Treat MySQL/PostgreSQL dump support as dialect-specific conversion, not universal execution.
- Handle ZIP/encryption only with format-aware safe extraction/decryption and strict limits.

### Phase 5 — Tenant model and deployment
- Define whether datasets are owner-scoped or multi-user shared before implementing tenant roles.
- Use identity-bound server-side routing; never let a client choose another tenant by URL/header.
- Verify actual Cloudflare free-tier limits at deployment time. Do not promise permanent free hosting or availability.

## Immediate next milestone

Implement tests and hardening first, then CRUD in a separate feature branch. Keep `main` unchanged until tests pass. Do not deploy untested changes to the live Worker.
