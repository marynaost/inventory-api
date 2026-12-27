# Spec: project skeleton

## Goal

A runnable inventory API skeleton with no business logic: project structure, database wiring, automated tests and a health check endpoint. Products, employees and any other domain tables or endpoints are out of scope.

## Decisions

See `docs/adr/0001-stack.md` and `docs/adr/0002-feature-based-structure.md`.

- Package manager: npm. Module system: ESM (`"type": "module"`).
- Node 26 runs `.ts` directly; `npm run typecheck` runs `tsc --noEmit`.
- Express 5; Drizzle ORM with `better-sqlite3`; migrations via `drizzle-kit generate`, stored in `drizzle/`, applied by `migrate()` at server start. The skeleton has no tables, so no migration files yet.
- Tests: Vitest + supertest, next to the code. Each test suite gets its own `:memory:` SQLite database passed to `createApp({ db })`.
- Config: `PORT` (default `3000`) and `DATABASE_PATH` (default `./data/inventory.db`), loaded from `.env` with `node --env-file-if-exists=.env`. `.env.example` lists both. `data/` is git-ignored.
- No linter, no CI.

## Structure

```
src/
  app.ts                  # createApp({ db }): mounts feature routers, no listen
  server.ts               # reads config, opens DB, runs migrations, listens
  features/
    health/
      health.routes.ts
      health.test.ts
  shared/
    config.ts
    db/client.ts          # opens SQLite + Drizzle, no `schema` option
    http/errors.ts        # JSON 404 + 500 handlers
drizzle/                  # generated migrations
drizzle.config.ts         # schema glob: src/features/**/*.schema.ts
```

## Behaviour

- `GET /health` runs `select 1` against the database.
  - Success: `200 {"status":"ok"}`.
  - Database failure: `503 {"status":"error"}`.
- Unknown route: `404` with a JSON body.
- Unhandled error: `500` with a JSON body; no stack trace in the response.

## Scripts

- `npm start`: run the server.
- `npm run dev`: run the server in watch mode.
- `npm test`: run Vitest once.
- `npm run typecheck`: `tsc --noEmit`.
- `npm run db:generate`: `drizzle-kit generate`.

## Docs

- `README.md`: setup, configuration, scripts.
- `GLOSSARY.md`, `docs/adr/0001-stack.md`, `docs/adr/0002-feature-based-structure.md` (already written).

## Done when

- `npm test` passes.
- `npm run typecheck` passes.
- With the server running, `GET /health` returns `200 {"status":"ok"}`.
