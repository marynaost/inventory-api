# JWT access tokens backed by a server-side session table

Employees sign in with email and password and get a JWT that is valid for 7 days. A plain JWT cannot be revoked before it expires, but logout must revoke the token on the server. So every token carries a `jti`, and the server keeps one row per issued token in a `sessions` table (an allowlist). A request is authenticated only if the JWT signature and `exp` are valid **and** its session row exists, is not revoked and has not expired. Because the server reads the database on every request anyway, it also reads the Employee's Role there instead of putting it in the token, so a Role change takes effect at once.

## Decisions

- Library: `jose`. Algorithm: HS256 with a shared secret from `JWT_SECRET`. The server refuses to start if `JWT_SECRET` is missing or shorter than 32 bytes.
- Token claims: `sub` (Employee id), `jti` (session id), `iat`, `exp`. No Role, no email.
- Lifetime: exactly 7 days from sign-in. No refresh tokens and no sliding renewal: after expiry the Employee signs in again.
- Passwords: Argon2id from the built-in `node:crypto` (`crypto.argon2`), with OWASP parameters (19 MiB memory, 2 passes, parallelism 1), a random 16-byte salt per password and the parameters stored with the hash. Node 26.15 runs it without an experimental warning. If it turns out to be unstable, use `crypto.scrypt` instead. No hashing dependency.
- Cleanup: on every successful sign-in, the server deletes all sessions that are expired or revoked. There is no background job, and there is no sign-in history.

## Accepted risks

These are deliberate. Do not "fix" them without a new ADR.

- **Passwords never change.** There is no password change for the Employee and no reset by an Administrator. An Administrator sets the password when creating the Employee.
- **Passwords live outside the system.** The Administrator gives the password to the Employee, for example in a message, and may keep a copy to remind a forgetful Employee. Anyone who reads those notes or messages can sign in as that Employee. The hash in the database does not protect against this.
- **No brute-force protection.** `POST /auth/login` has no rate limiting.
- **No deactivation.** An Employee who leaves keeps access until someone removes it in the database by hand.

## Considered options

- Denylist of revoked `jti`: rejected, it cannot revoke all sessions of one Employee and still needs cleanup.
- `token_version` column on the Employee: rejected, logout would sign the Employee out on every device.
- `jsonwebtoken`: rejected in favour of `jose`, which has no dependencies and a promise-based API.
- `argon2` or `bcrypt` packages: rejected, they are native modules (see ADR-0001) and Node now has the algorithm built in.

## Consequences

- Every authenticated request costs one database query (session joined with Employee). With SQLite in one file this is cheap.
- Changing `JWT_SECRET` invalidates all tokens.
- `sessions.employee_id` has no database foreign key: ADR-0002 forbids one feature's schema from importing another's. The auth code checks that the Employee exists.
