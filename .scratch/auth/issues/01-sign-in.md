# 01: First Administrator and sign-in

**What to build:** A shop owner creates the first Administrator with a command-line script, and that Administrator signs in with email and password and gets a token valid for 7 days. Follow the spec in `.scratch/auth/spec.md` and ADR-0002, ADR-0003. Authentication is not enforced on other endpoints yet (ticket 02).

**Blocked by:** None (can start immediately)

Status: done

**Manual check:** run `npm run admin:create -- --email <email> --name <name>`, enter the password twice, start the server, then `POST /auth/login` with that email and password returns a token.

- [x] Before writing code: check in the Node 26 docs whether the built-in Argon2 API is stable (otherwise use built-in scrypt, per ADR-0003), and whether `jose` takes the current time from `Date.now()` (otherwise add an optional clock to the app factory dependencies). Record the findings under `## Comments` in this file.
- [x] New dependency `jose`.
- [x] One migration adds the Employee table and the session table as described in the spec.
- [x] Config requires `JWT_SECRET` of at least 32 bytes and throws otherwise; tested. `.env.example` lists it with a placeholder and a command that generates a value.
- [x] The app factory takes the signing secret as a dependency next to the database.
- [x] The Employees service creates an Employee (email trimmed and lower-cased, unique; name not empty; password 8 to 256 characters; Role `admin` or `storekeeper`) and verifies an email and password pair. Passwords are stored only as salted Argon2id (or scrypt) hashes.
- [x] `POST /auth/login` is public. `200 {token, expiresAt}` for valid credentials, also with different email case and surrounding spaces. The token is HS256 with claims `sub`, `jti`, `iat`, `exp` and lives exactly 7 days; a session row is created with the same expiry.
- [x] `POST /auth/login` returns `401 {"error":"Invalid email or password"}` for an unknown email and for a wrong password, with the same body; `400` for a malformed body.
- [x] `npm run admin:create -- --email <email> --name <name>` asks for the password twice without echo, never reads it from arguments or environment, runs migrations, and creates an Employee with Role `admin`. It does not need `JWT_SECRET`. Invalid input, mismatched passwords or an existing email print a message and exit with code 1.
- [x] Tests go through the HTTP seam (app factory, in-memory database, supertest) and create the Administrator through the same Employees service function the script calls. The terminal prompt is checked by hand.
- [x] README: `JWT_SECRET`, the `admin:create` script, the sign-in endpoint.
- [x] `npm test` and `npm run typecheck` pass.

## Comments

**Pre-implementation checks (2026-12-27, Node 26.15.0, jose 6.3.1):**

- Built-in Argon2: the Node 26 crypto docs (v26.15.1) list `crypto.argon2` and `crypto.argon2Sync` as "Added in: v24.7.0" with no own Stability marker, so they inherit the `crypto` module's Stability 2 (Stable). A test call with `argon2id` ran without an experimental warning. Decision: use Argon2id, not scrypt. `memory` is in KiB, so 19 MiB is `memory: 19456`.
- `jose` time source: `jwtVerify` uses `options.currentDate ?? new Date()`, and `SignJWT.setIssuedAt()` without an argument uses `new Date()` (`dist/webapi/lib/jwt_claims_set.js`). Vitest fake timers that fake `Date` therefore move `jose`'s clock. No clock dependency is added to the app factory.
