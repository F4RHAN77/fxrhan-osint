# FXRHAN OSINT

**Database-to-API package generator.** Users will upload a database, receive a generated self-hostable API project, and deploy it on their own infrastructure.

## Product target

- Input priority: SQLite, MySQL/MariaDB, PostgreSQL, JSON, CSV.
- Output targets: SQLite or PostgreSQL.
- Large uploads: target 1–2 GB using direct multipart object-storage uploads.
- Processing: background jobs on a separate conversion runtime.
- Delivery: downloadable API project with Docker, documentation, and conversion report.
- Hosting model: users host their own generated APIs.

## Current implementation status

The current Worker is an early prototype with D1 metadata/legacy import routes. It is **not yet** capable of 1–2 GB uploads, the full V1 input formats, background conversion, or generating deployable API packages. Do not treat the current 20 MiB legacy importer as the V1 upload pipeline.

## Repository files

- `worker.js` — current Cloudflare Worker control API and legacy importer.
- `wrangler.toml` — current Worker and D1 configuration.
- `index.html` — public GitHub Pages landing page.
- `BACKEND_SETUP.md` — verified current API setup and routes.
- `DATABASE_ADAPTERS.md` — adapter, output, security, and delivery roadmap.
- `test.mjs` — Node.js built-in tests for parser behavior and route contracts.

## Development

Requires Node.js 20 or later.

```bash
npm test
```

Deployment is deliberately separate from tests. Configure Cloudflare bindings and secrets before running `npx wrangler deploy`.

## Security

Never commit `.dev.vars`, `.env`, API keys, passwords, uploaded database files, or generated user data.
