# inventory-api

Stock accounting API for a small shop. TypeScript, Express 5, Drizzle ORM and SQLite in one file.

Employees sign in with email and password and get a token valid for 7 days. The first Administrator is created with a command-line script.

## Requirements

- Node.js 26 or newer (runs TypeScript directly, no build step)
- npm

## Setup

```sh
npm install
cp .env.example .env
# Put a generated value into JWT_SECRET in .env (the command is in .env.example)
npm run admin:create -- --email owner@example.com --name "Shop Owner"
npm start
```

`admin:create` asks for the password twice and does not show it.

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
| `JWT_SECRET`    | none, required        | Secret for signing tokens, at least 32 bytes. The server refuses to start without it. Changing it signs every Employee out |

Variables are read from the environment and from `.env` if it exists.

## Scripts

| Script                | What it does                                              |
| --------------------- | --------------------------------------------------------- |
| `npm start`           | Run migrations, then start the server                     |
| `npm run dev`         | Same, and restart on file changes                         |
| `npm test`            | Run the tests once (Vitest)                               |
| `npm run typecheck`   | Check types with `tsc --noEmit`                           |
| `npm run db:generate` | Generate a SQL migration from `src/features/**/*.schema.ts` |
| `npm run admin:create -- --email <email> --name <name>` | Run migrations, then create an Employee with Role `admin`. Asks for the password twice in the terminal, without echo; never reads it from arguments or the environment. Needs `DATABASE_PATH` only, not `JWT_SECRET`. Exits with code 1 on invalid input, mismatched passwords or an existing email |

## Endpoints

Every endpoint except `GET /health` and `POST /auth/login` requires the header `Authorization: Bearer <token>`. Without a valid token the answer is always `401 {"error":"Unauthorized"}`, also for unknown paths. With a valid token an unknown path returns `404`. New endpoints are protected automatically: see `docs/adr/0004-authentication-by-default.md`.

- `GET /health`: `200 {"status":"ok"}` when the server and database work, `503 {"status":"error"}` when the database does not answer.
- `POST /auth/login`: body `{"email": "...", "password": "..."}`. The email is matched regardless of letter case and surrounding spaces.
  - `200 {"token": "...", "expiresAt": "<ISO 8601>"}`: the token is valid for exactly 7 days.
  - `401 {"error":"Invalid email or password"}` for an unknown email or a wrong password (the same body in both cases).
  - `400 {"error":"..."}` for a malformed body.
- `POST /auth/logout`: no body. `204`; the token stops working at once. Other devices of the same Employee stay signed in. Repeating it with the same token returns `401`.
- `POST /employees` (Administrator only): body `{"email": "...", "name": "...", "password": "...", "role": "admin"}`; `role` is `admin` or `storekeeper`. Adds an Employee, who can sign in at once.
  - `201 {"id": 2, "email": "...", "name": "...", "role": "...", "createdAt": "<ISO 8601>"}`: the email is stored in lower case and without surrounding spaces. The password is never returned.
  - `400 {"error":"..."}` for a missing field, empty name, invalid email, password shorter than 8 or longer than 256 characters, or unknown Role.
  - `403 {"error":"Forbidden"}` for a Storekeeper.
  - `409 {"error":"Email already in use"}` for an email that is taken, in any letter case or with surrounding spaces.

Error bodies have the shape `{"error": "<message>"}`.

## Client contract

- Keep the token in the platform's secure storage: Keychain (iOS, macOS), Keystore (Android), or an httpOnly cookie or memory in a browser. Never keep it in plain local storage.
- On sign-out, call `POST /auth/logout` and delete the token locally even if the call fails.
- On any `401` from an endpoint that requires a token, delete the token and ask the Employee to sign in again.

## Project structure

Code is grouped by feature (domain area), not by technical role. See `docs/adr/0002-feature-based-structure.md` for the rules, and `docs/adr/0001-stack.md` for the stack.

```
src/
  app.ts              # createApp({ db, jwtSecret }): mounts feature routers
  server.ts           # config, database, migrations, listen
  create-admin.ts     # admin:create script: creates an Administrator
  features/<feature>/ # routes, schema, service, repository, tests
  shared/             # config, database client, HTTP error handling
drizzle/              # generated SQL migrations
```
