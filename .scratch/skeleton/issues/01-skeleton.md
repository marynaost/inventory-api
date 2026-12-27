# 01: Project skeleton with health check

Status: done

## What

Build the skeleton described in `.scratch/skeleton/spec.md`. Follow `docs/adr/0001-stack.md` and `docs/adr/0002-feature-based-structure.md`.

## Acceptance criteria

- [x] `package.json` (ESM) with scripts `start`, `dev`, `test`, `typecheck`, `db:generate`.
- [x] `tsconfig.json` set up for Node 26 type stripping (erasable syntax only, `.ts` import extensions, `noEmit`).
- [x] `drizzle.config.ts` with schema glob `src/features/**/*.schema.ts` and output `drizzle/`.
- [x] `src/shared/config.ts` reads `PORT` and `DATABASE_PATH` with defaults.
- [x] `src/shared/db/client.ts` opens SQLite with Drizzle, without the `schema` option.
- [x] `src/shared/http/errors.ts` returns JSON 404 and 500.
- [x] `src/app.ts` exports `createApp({ db })` and mounts the health router explicitly.
- [x] `src/server.ts` runs migrations from `drizzle/` and listens on `PORT`.
- [x] `src/features/health/health.routes.ts`: `GET /health` returns `200 {"status":"ok"}`, or `503 {"status":"error"}` when the database query fails.
- [x] `src/features/health/health.test.ts` covers 200, 503 and an unknown route returning 404.
- [x] No `index.ts` or barrel files.
- [x] `.env.example`, `.gitignore` (`node_modules/`, `data/`, `.env`), `README.md`.
- [x] `npm test` and `npm run typecheck` pass.
- [x] With the server running, `GET /health` returns 200.

## Out of scope

Products, employees and any other domain tables or endpoints. Linter. CI.

## Comments
