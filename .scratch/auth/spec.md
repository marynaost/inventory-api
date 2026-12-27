# Spec: employee authentication

Status: ready-for-agent

Terms follow the glossary: Employee, Role, Administrator, Storekeeper, Session. Decisions are recorded in ADR-0003 (JWT with server sessions) and ADR-0004 (authentication by default); the code layout follows ADR-0002.

## Problem Statement

The inventory API is open: anyone who can reach it can call every endpoint. The shop is about to add endpoints that read and change stock, and it must know which Employee is calling and whether that Employee may do it. There is no notion of an Employee in the system yet, no way to sign in, and no way to take access away from a signed-in device.

## Solution

Employees sign in with their email and password and get a token that is valid for 7 days. They send it with every request. Without a valid token, only the health check and sign-in work; every other endpoint, including any endpoint added later, answers `401`. Signing out revokes the token on the server at once.

There is no public registration. The first Administrator is created with a command-line script on the server. After that, Administrators add Employees, Administrators or Storekeepers, through the API and give them their passwords. Passwords never change.

## User Stories

1. As an Employee, I want to sign in with my email and password, so that I can use the API.
2. As an Employee, I want my email to be matched regardless of letter case and surrounding spaces, so that I do not fail to sign in because of how I typed it.
3. As an Employee, I want to get a token and its expiry time when I sign in, so that my client knows how long I stay signed in.
4. As an Employee, I want my token to stay valid for 7 days, so that I do not have to sign in every day.
5. As an Employee, I want to sign in again after 7 days, so that a lost device does not keep access forever.
6. As an Employee, I want to sign in on several devices at once, so that I can use a phone and a computer.
7. As an Employee, I want to sign out, so that the token on this device stops working at once.
8. As an Employee, I want signing out on one device to leave my other devices signed in, so that I do not lose work elsewhere.
9. As an Employee, I want a used-up token (signed out or expired) to be refused, so that nobody can reuse it.
10. As an Employee, I want a wrong email and a wrong password to give the same answer, so that nobody can find out which emails exist.
11. As an Employee, I want a clear `400` when my sign-in request is malformed, so that the client developer can fix it.
12. As an Administrator, I want to add a new Employee with email, name, password and Role, so that new people can work with the stock.
13. As an Administrator, I want to add another Administrator, so that the shop does not depend on one person.
14. As an Administrator, I want to add a Storekeeper, so that they can handle stock without managing people.
15. As an Administrator, I want a clear `409` when the email is already taken (in any letter case), so that I do not create duplicates.
16. As an Administrator, I want a clear `400` for an empty name, invalid email, password shorter than 8 or longer than 256 characters, or unknown Role, so that I can correct the input.
17. As an Administrator, I want the response to show the created Employee without the password, so that I can confirm what was saved and the password is not echoed.
18. As a Storekeeper, I want to be refused with `403` when I try to add an Employee, so that only Administrators manage people.
19. As a shop owner setting up the server, I want a command that creates the first Administrator, so that someone can sign in when nobody exists yet.
20. As a shop owner, I want that command to ask for the password in the terminal without showing it, and to ask twice, so that the password does not end up in shell history and has no typo.
21. As a shop owner, I want that command to fail with a clear message and a non-zero exit code if the email exists or the input is invalid, so that a script using it notices.
22. As a shop owner, I want the server to refuse to start without a strong signing secret, so that tokens cannot be forged because of a missing setting.
23. As a shop owner, I want passwords stored only as salted hashes, so that a copied database file does not reveal them.
24. As a developer adding a new endpoint, I want it to require authentication without extra code, so that I cannot forget to protect it.
25. As a developer, I want to read the calling Employee's id and Role in my handler, so that I can check permissions.
26. As a developer, I want a Role change in the database to take effect on the next request, so that I do not wait 7 days for tokens to expire.
27. As a client developer, I want every authentication failure to be the same `401` body, so that my client handles it in one place.
28. As a client developer, I want a request to an unknown path without a token to get `401`, not `404`, so that the API does not reveal which paths exist.
29. As a client developer, I want a request to an unknown path with a valid token to get `404`, so that I can tell a typo from an auth problem.
30. As a client developer, I want written guidance on storing and deleting the token, so that my client keeps it safe.
31. As an operator, I want old sessions to be cleaned up without a background job, so that the database does not grow forever.
32. As an operator, I want removing an Employee from the database by hand to cut their access at once, so that I have an emergency stop until deactivation exists.

## Implementation Decisions

### Modules

- **Employees feature** (new). Owns the Employee table, password hashing and checking, creation of Employees with all validation rules, and the endpoint that creates Employees. Its service is the only interface other features use: create an Employee, verify an email and password pair (returns the Employee or nothing), find an Employee by id.
- **Auth feature** (new). Owns the session table, sign-in, sign-out and the `requireAuth` middleware. It exposes two routers: a public one with sign-in and a protected one with sign-out. It depends on the Employees service. The Employees feature does not depend on Auth.
- **App factory** (modified). Takes the signing secret as a new dependency next to the database. Mounts routers in the order fixed by ADR-0004: health, public auth router, `requireAuth`, then every other router (protected auth router, employees), then the 404 and error handlers.
- **Config** (modified). Reads the new required variable `JWT_SECRET` and throws if it is missing or shorter than 32 bytes.
- **Admin creation script** (new). A thin entry point next to the server entry point. It parses `--email` and `--name`, reads the password twice from the terminal without echo, opens the database, runs migrations and calls the Employees service to create an Employee with Role `admin`. It needs only the database path, not `JWT_SECRET`. A new npm script `admin:create` runs it.

### Schema

One new migration with two tables. Timestamps are integer milliseconds.

- `employees`: integer id (autoincrement), email (unique, stored trimmed and in lower case), name, password hash (Argon2id string carrying salt and parameters), Role (`admin` or `storekeeper`), creation time.
- `sessions`: text id equal to the token's `jti` (random UUID), Employee id (indexed, no database foreign key because of ADR-0002, see ADR-0003), creation time, expiry time (creation + 7 days), revocation time (empty until sign-out).

### Tokens and passwords

- JWT via the new dependency `jose`, HS256, secret from `JWT_SECRET`. Claims: `sub` (Employee id as a string), `jti`, `iat`, `exp`. No Role and no email in the token.
- Lifetime exactly 7 days. No refresh, no sliding renewal.
- Passwords hashed with Argon2id from the Node built-in crypto module (19 MiB, 2 passes, parallelism 1, 16-byte random salt), compared in constant time. If the built-in Argon2 API is not stable in Node 26, use the built-in scrypt instead; no hashing dependency either way.
- Password rules: 8 to 256 characters, nothing else. Passwords never change after creation (accepted risk, ADR-0003).

### Authentication flow

- `requireAuth` reads `Authorization: Bearer <token>`, verifies signature and expiry, then loads the session joined with its Employee. It accepts the request only if the session exists, is not revoked, has not expired and its Employee exists. It then sets the Employee's id and Role on the response locals.
- Every failure gives `401 {"error":"Unauthorized"}`.
- Role checks read the Role from the response locals and answer `403 {"error":"Forbidden"}`.

### API contracts

All error bodies have the shape `{"error": "<message>"}`. Request bodies are validated by hand; no validation dependency.

- `POST /auth/login` (public). Body `{email, password}`, both strings. `200 {token, expiresAt}` with `expiresAt` in ISO 8601. On success it creates a session and then deletes every expired or revoked session of all Employees. `400` for a malformed body. `401 {"error":"Invalid email or password"}` for an unknown email or a wrong password.
- `POST /auth/logout` (authenticated). No body. `204`, sets the revocation time of the current session. Repeating it with the same token gives `401`.
- `POST /employees` (Administrator). Body `{email, name, password, role}`. `201 {id, email, name, role, createdAt}`. `400` for an invalid field, `401` without a valid token, `403` for a Storekeeper, `409 {"error":"Email already in use"}` for a duplicate email in any letter case.
- Unknown path: `401` without a valid token, `404` with one.

### Configuration and docs

- `.env.example` gets `JWT_SECRET` with a placeholder and a one-line command that generates a random value.
- README gets the new variable, the new script, the three endpoints and a client contract: keep the token in the platform's secure storage (Keychain, Keystore, or an httpOnly cookie or memory in a browser), never in plain local storage; on sign-out call the logout endpoint and delete the token locally even if the call fails; on any `401` delete the token and ask the Employee to sign in again.

## Testing Decisions

- A good test drives the feature from the outside and checks only observable behavior: status codes, response bodies, and whether a token works afterwards. Tests do not query tables, inspect hashes or call repositories directly. One exception: the "Employee removed from the database" case deletes the row with a direct SQL statement, because no API can do it.
- **Seam 1: HTTP.** The app factory with a fresh in-memory SQLite database and a test secret per suite, driven by supertest. Tests set up data only through the Employees service (to create the first Administrator) and the HTTP API. This covers sign-in, sign-out, `requireAuth`, Role checks, validation, duplicate emails, and the `401`/`404` behavior on unknown paths.
- **Seam 2: Administrator creation.** The tests call the Employees service function that the script calls, then sign in over HTTP to prove the Administrator works. The terminal prompt and argument parsing are checked by hand.
- **Expiry.** Tests fake only `Date` with Vitest fake timers, move the clock 7 days forward and expect `401`. Timers and supertest stay real. Check first that `jose` reads time from `Date.now()`; if it does not, add an optional clock to the app factory dependencies.
- **Config.** `loadConfig` is tested for missing and too-short `JWT_SECRET`.
- Prior art: the health check tests, which build the app with an in-memory database and use supertest.
- Test cases must include at least: valid sign-in; email with different case and spaces; unknown email and wrong password giving the same `401` body; malformed body; logout then reuse of the token; logout on one session leaves another valid; expired token; token signed with another secret; missing header and wrong scheme; Employee removed from the database; Administrator creates Storekeeper and Administrator; Storekeeper gets `403`; duplicate email in other case gives `409`; each invalid field gives `400`; response never contains the password or hash; unknown path with and without a token; cleanup on sign-in removes expired and revoked sessions (observed through those tokens staying refused).

## Out of Scope

- Public registration.
- Rate limiting or lockout on sign-in.
- Deactivating or deleting Employees through the API, and revoking all of an Employee's sessions.
- Any password change or reset, by the Employee or by an Administrator.
- Refresh tokens and sliding sessions.
- Roles other than Administrator and Storekeeper; listing, reading or editing Employees.
- Sign-in history or audit log.
- Any client and its token storage (only documented).

## Further Notes

- The accepted risks in ADR-0003 are deliberate: passwords are known to the Administrator and may be kept or sent outside the system; they never change; sign-in has no brute-force protection; there is no deactivation.
- Changing `JWT_SECRET` signs every Employee out.
- Storekeeper permissions grow with the stock endpoints; until then a Storekeeper can only sign out.
- Tickets will be cut from this spec later.
