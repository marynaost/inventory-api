# 02: Authentication by default and sign-out

**What to build:** Every endpoint except `GET /health` and `POST /auth/login` requires a valid token, including endpoints added later. An Employee signs out, and the token stops working at once on that device only. Follow `.scratch/auth/spec.md`, ADR-0003 and ADR-0004.

**Blocked by:** 01 (First Administrator and sign-in)

Status: ready-for-agent

**Manual check:** sign in as the Administrator from ticket 01. A request to an unknown path returns `404` with the token and `401` without it. `POST /auth/logout` returns `204`; the same token then gets `401`.

- [ ] The app mounts routers in the ADR-0004 order: health, public auth router, `requireAuth`, protected routers, then the 404 and error handlers.
- [ ] `requireAuth` accepts `Authorization: Bearer <token>` only if the signature and expiry are valid, the session exists, is not revoked and has not expired, and its Employee exists. It puts the Employee's id and Role on the response locals.
- [ ] Every failure returns `401 {"error":"Unauthorized"}` with the same body: missing header, wrong scheme, malformed token, token signed with another secret, expired token (clock moved 7 days forward with fake `Date` only), revoked session, Employee removed from the database.
- [ ] Unknown path: `401` without a valid token, `404` with one. `GET /health` and `POST /auth/login` still work without a token.
- [ ] `POST /auth/logout` returns `204` and revokes only the current session: a second session of the same Employee keeps working, and repeating logout with the same token returns `401`.
- [ ] Every successful sign-in deletes all expired and revoked sessions; their tokens stay refused.
- [ ] Tests go through the HTTP seam. The only direct database access is deleting an Employee row for the "Employee removed" case.
- [ ] README: the sign-out endpoint, the authentication rule, and the client contract (secure storage, delete the token on sign-out even if the call fails, delete it on any `401`).
- [ ] `npm test` and `npm run typecheck` pass.
