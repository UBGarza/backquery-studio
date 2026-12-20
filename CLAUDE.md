# Backquery Studio

A small, local, Streamlit-style web app: enter an **artist**, a **topic**, and a **passage**; a language model (OpenAI or Anthropic, chosen in Settings) writes the well-formed question that the passage answers; you review/edit it and save the record to Postgres to build a collection over time.

Three modes (Settings): **Studio** (the form + collection table), **Flashcards** (read-only review), and **Batch** (upload a CSV as a named batch, work through its rows with the same form prefilled, export `<batch name>.csv`). Batch rows live in `batch_rows` (the uploaded values, never changed, including the optional `passage_id` and `source_url` columns, which are stored and exported but never shown or sent to the model) and point at the `qa_items` record saved from them (`item_id`); a record's `batchName` is looked up through that link. Saving a row also copies its `passage_id` and `source_url` onto the record (`qa_items`), so they survive the batch being deleted.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install all workspace dependencies |
| `npm run db:up` | Start Postgres in Docker (host port `DB_PORT`, default 5433), create/update the DB user and databases from `.env` (`docker/db-start.sh`), and wait until ready |
| `npm run typecheck` | Type-check every workspace (`tsc --noEmit`) |
| `npm test` | Run all tests (Vitest) |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:studio` | Browse the database in Drizzle Studio (prints a local.drizzle.studio URL; Ctrl+C to stop) |
| `npm run app:up` / `app:down` | Build and run the app in Docker on http://localhost:8080 / stop it (DB keeps running) |
| `npm run build -w @backquery/server` | Bundle the server to `apps/server/dist/server.mjs` (esbuild); web: `npm run build -w @backquery/web` |
| `npm run dev` | Run server (`PORT`, default 3001) and web (5173, or the next free port — the terminal shows the URL) together. The server (`apps/server/dev.mjs`) restarts on changes to its code, `packages/shared`, or `.env` |
| `npm run test:coverage` | Tests with a coverage report (HTML in `coverage/`) |
| `npm run test:watch` | Re-run tests on every save |
| `npm run screenshots` | Retake the README images in `.github/screenshots/` (`scripts/screenshots.ts`): test database, sample data, Chrome/Edge via `playwright-core`, no model calls. Rerun after a visible UI change |

First-time setup: `npm install` → `cp .env.example .env` (only if it doesn't exist yet; copying again overwrites the keys) and fill in `DB_NAME`, `DB_USER`, `DB_PASSWORD` and `TEST_DB_NAME` (`DB_NAME` + `_test`), plus `OPENAI_API_KEY` and/or `ANTHROPIC_API_KEY` → `npm run db:up` → `npm run db:migrate` → `npm run dev` (same steps as `README.md`).

**One settings file:** `.env` at the repo root is the single source of every setting. The server (`apps/server/src/env.ts`), drizzle-kit, the tests, the Vite dev proxy, and `docker-compose.yml` all read it. Never hard-code a setting such as a DB name, user, password, host, or port in another file, and never give one a default: the database settings (`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, or a complete `DATABASE_URL`) are required, and a missing or blank one stops startup. `docker-compose.yml` uses `${VAR:?…}` for them, never `${VAR:-default}` (`env.test.ts` checks this). Changing `DB_NAME`/`DB_USER`/`DB_PASSWORD` needs only `npm run db:up` (+ `db:migrate` for a new DB; a new `DB_NAME` also needs a matching `TEST_DB_NAME`).

## Structure

```
packages/shared/   Zod schemas + inferred types — used by BOTH web and server
apps/server/       Express API, Drizzle (Postgres), OpenAI + Anthropic calls (llm/ adapters), pino logging
apps/web/          Vite + React UI
docker/            db-start.sh: starts Postgres, then creates/updates DB_USER, DB_NAME and DB_NAME_test from .env
logs/              server.log — git-ignored; location set by LOG_DIR
```

## Conventions

- `strict` TypeScript everywhere (see `tsconfig.base.json`). No `any`, no non-null `!`, no `as` casts on data crossing a boundary (HTTP, DB, model APIs).
- Validate at boundaries with the Zod schemas in `@backquery/shared`; derive types from schemas (`z.infer`, Drizzle `$inferSelect`) — never redeclare them by hand.
- Inject dependencies (DB repos, the query generator) into `createApp(deps)` so tests can pass fakes. Provider-specific code lives only in `apps/server/src/llm/<provider>.ts` adapters; everything else uses the provider-neutral `QueryGenerator`.
- API keys come **only** from `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` in `.env` at the repo root (git-ignored). Never store them in the database, accept them over the API, return them in a response, log them, or put them in the web bundle.
- Every error response body is `{ error: string }`.
- Local-only by default: the API listens on `HOST` (default `127.0.0.1`), Postgres is published on `127.0.0.1` only (port `DB_PORT`), and every request passes the Host allowlist (`localhost`, `127.0.0.1`, `[::1]`, plus `ALLOWED_HOSTS`). Never change these defaults to `0.0.0.0`.
- Log through the injected pino `logger` (never `console.log` in server code; the one exception is the startup banner in `apps/server/src/index.ts`, which prints the URL and log path for whoever ran the command). Logs go to `logs/server.log` (or `LOG_DIR`), JSON lines, level set by `LOG_LEVEL`. Never log keys, headers, or passage text above `debug`.
- Tests first (red → green), written alongside each step. Tests use the test database (`DB_NAME` + `_test`), never the real DB. They run only when `TEST_DB_NAME` (or `TEST_DATABASE_URL`) names exactly that database; `apps/server/test/test-target.ts` refuses anything else before connecting, and `test-db.ts` checks `current_database()` on each connection. Don't weaken these checks.

## Build rules

- **Branches:** `main` holds finished work only. Start each piece of work on a feature branch from `main` (`feat/<topic>`, `fix/<topic>`, `chore/<topic>`), commit there, and merge it into `main` when it is done and its tests pass; then delete the feature branch. Never commit directly to `main`. Push only when the user asks.
- **Pause rule:** build one step at a time — working state, its tests, a commit — then stop and wait for the user to say "continue".
- **CI:** `.github/workflows/ci.yml` runs typecheck, both builds and `npm test` against a throwaway PostgreSQL 16, started with `npm run db:up` from a `.env` the job writes with fresh random credentials (no repository secrets). Keep it passing; if you add a required setting or a build step, update the workflow too.
- There is no `docs/` folder; keep `README.md` up to date instead.
- **Version:** only in the root `package.json`. `apps/web/build-info.ts` bakes it (and the git commit, or `APP_COMMIT` in Docker, passed by `docker/app-up.mjs`) into the web build for Settings › About.
- **License copies:** `apps/web/public/licenses/` holds copies of `LICENSE` and the two font licenses; `licenses.test.ts` fails if they drift from their sources. After a font update, copy them again.
