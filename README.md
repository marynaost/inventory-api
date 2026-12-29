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

## Employee accounts

There is no public registration: nobody can create their own account. Accounts are made like this:

1. The first Administrator is created with `npm run admin:create` on the server. This is a script, not an HTTP endpoint.
2. An Administrator signs in with `POST /auth/login` and adds other Employees, Administrators or Storekeepers, with `POST /employees`. Only an Administrator may do this; it needs a token.
3. The Administrator gives the new Employee their password. Passwords never change.

So without a token only `GET /health` and `POST /auth/login` work.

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

### Stock

Only a Storekeeper may change stock data; an Administrator gets `403 {"error":"Forbidden"}` on every write endpoint, before the body or the id is checked. Every Employee may read. A non-integer or unknown Product id gives `404 {"error":"Not found"}`. Times are ISO 8601 strings.

Quantities are JSON numbers in the Product's Unit of measure: greater than zero, at most 1,000,000,000, with at most three decimal places, and whole for `pcs`. A string such as `"1"` is refused. See `docs/adr/0006-quantities-as-integer-thousandths.md`.

A Product is `{"id": 1, "name": "...", "sku": "...", "unit": "kg", "reorderLevel": null, "createdAt": "<ISO 8601>"}`. `reorderLevel` is a number or `null` (no Reorder Level). A Reorder Level follows the rules for quantities, except that `0` is allowed.

- `POST /products` (Storekeeper only): body `{"name": "...", "sku": "...", "unit": "kg", "reorderLevel": 2.5}`; `reorderLevel` is optional. `unit` is one of `pcs`, `kg`, `g`, `l`, `m`.
  - `201` with the Product. The name and the SKU are stored without surrounding spaces; the SKU keeps its letter case. Without `reorderLevel`, the Product has `reorderLevel: null`.
  - `400 {"error":"..."}` for a missing field, a name that is empty or longer than 200 characters, a SKU that is empty, longer than 64 characters or contains spaces, an unknown Unit of measure, or an invalid Reorder Level.
  - `409 {"error":"SKU already in use"}` for a SKU another Product has, in any letter case.
- `GET /products`: `200` with all Products, sorted by name ignoring letter case, then by id.
- `GET /products/:id`: `200` with the Product.
- `PATCH /products/:id` (Storekeeper only): body with `name`, `reorderLevel` or both, for example `{"reorderLevel": 3}`. A field that is not sent stays as it is; `"reorderLevel": null` removes the Reorder Level.
  - `200` with the updated Product.
  - `400 {"error":"..."}` for a body with neither field, an invalid name or Reorder Level, or a body that contains `sku` or `unit`: they never change.
- `POST /products/:id/receipts` (Storekeeper only): body `{"quantity": 1.25, "note": "..."}`; `note` is optional. Records a Receipt.
  - `201 {"id": 1, "productId": 1, "type": "receipt", "quantity": 1.25, "note": "...", "recordedAt": "<ISO 8601>", "recordedBy": {"id": 2, "name": "..."}}`. The server sets `recordedAt` and `recordedBy` (the signed-in Employee); the client cannot. The note is stored without surrounding spaces; an empty note becomes `null`.
  - `400 {"error":"..."}` for an invalid quantity or a note longer than 500 characters.
- `POST /products/:id/write-offs` (Storekeeper only): body `{"quantity": 1.25, "note": "..."}`; `note` is optional. Records a Write-off for any reason: sale, damage, loss or own use. The checks run in this order: body, Product, Stock Level.
  - `201` with the Stock Movement, as for a Receipt, but with `"type": "write-off"`. The Stock Level goes down by the quantity. A Write-off of exactly the Stock Level is allowed and leaves `0`.
  - `400 {"error":"..."}` for an invalid quantity or note, by the same rules as for a Receipt. The rule that a quantity in `pcs` is whole needs the Product, so for an unknown Product it gives `404`.
  - `404 {"error":"Not found"}` for an unknown Product.
  - `409 {"error":"Write-off is larger than the Stock Level", "stockLevel": 0.3}` when the quantity is larger than the current Stock Level, even by `0.001`. Nothing is recorded, so a Stock Level is never negative.
- `GET /products/:id/movements`: `200` with all Stock Movements of the Product, each in the same shape as the `201` answer of a Receipt or Write-off. `recordedBy` names the Employee who recorded it. Newest first; Stock Movements with the same `recordedAt` are ordered by id, highest first. A Product with no Stock Movements gives `200 []`.
- `GET /stock-levels`: `200` with one row per Product, sorted like `GET /products`: `{"productId": 1, "name": "...", "sku": "...", "unit": "kg", "stockLevel": 2.5, "reorderLevel": 3, "needsReorder": true}`. A Product with no Stock Movements has `stockLevel: 0`. `needsReorder` is `true` when the Stock Level is at or below the Reorder Level; a Product without a Reorder Level always has `needsReorder: false`, even at `0`.
  - `GET /stock-levels?needsReorder=true` lists only the rows with `needsReorder: true`; `needsReorder=false` lists only the others.
  - `400 {"error":"..."}` for any other value of `needsReorder`, including an empty one or the parameter given twice.

Stock Movements are never changed or deleted, and Products are never deleted: there are no endpoints for it. See `docs/adr/0005-append-only-stock-movements.md`.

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
