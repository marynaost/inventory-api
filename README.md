# inventory-api

Stock accounting API for a small shop. TypeScript, Express 5, Drizzle ORM and SQLite in one file.

This is the project skeleton: it has a health check endpoint and no business logic yet.

## Requirements

- Node.js 26 or newer (runs TypeScript directly, no build step)
- npm

## Setup

```sh
npm install
cp .env.example .env   # optional: defaults work without it
npm start
```

Check that the server works:

```sh
curl http://localhost:3000/health
# {"status":"ok"}
```

## Configuration

| Variable        | Default               | Meaning                                                   |
| --------------- | --------------------- | --------------------------------------------------------- |
| `PORT`          | `3000`                | Port the HTTP server listens on                           |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite database file; its folder is created if missing    |

Variables are read from the environment and from `.env` if it exists.

## Scripts

| Script                | What it does                                              |
| --------------------- | --------------------------------------------------------- |
| `npm start`           | Run migrations, then start the server                     |
| `npm run dev`         | Same, and restart on file changes                         |
| `npm test`            | Run the tests once (Vitest)                               |
| `npm run typecheck`   | Check types with `tsc --noEmit`                           |
| `npm run db:generate` | Generate a SQL migration from `src/features/**/*.schema.ts` |

## Endpoints

- `GET /health`: `200 {"status":"ok"}` when the server and database work, `503 {"status":"error"}` when the database does not answer.

## Project structure

Code is grouped by feature (domain area), not by technical role. See `docs/adr/0002-feature-based-structure.md` for the rules, and `docs/adr/0001-stack.md` for the stack.

```
src/
  app.ts              # createApp({ db }): mounts feature routers
  server.ts           # config, database, migrations, listen
  features/<feature>/ # routes, schema, service, repository, tests
  shared/             # config, database client, HTTP error handling
drizzle/              # generated SQL migrations
```
