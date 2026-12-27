# Every endpoint requires authentication unless it is mounted before `requireAuth`

New endpoints must be protected without anyone remembering to protect them. So `src/app.ts` mounts routers in a fixed order: first the public ones (`GET /health`, `POST /auth/login`), then the global `requireAuth` middleware, then every other router, including `POST /auth/logout`. A router added at the end is protected automatically; making an endpoint public is an explicit act of moving it above `requireAuth`.

## Rules

- The public list is exactly `GET /health` and `POST /auth/login`. Adding to it needs a review.
- `requireAuth` answers `401 {"error":"Unauthorized"}` for a missing, malformed, invalid, expired or revoked token, with the same body in every case.
- On success, `requireAuth` puts `{ id, role }` of the Employee in `res.locals.employee`. Role checks read it from there and answer `403 {"error":"Forbidden"}`.

## Consequences

- A request without a valid token to an unknown path gets `401`, not `404`. A client without a token cannot learn which paths exist.
- The `/auth` feature has two routers: a public one (login) and a protected one (logout), mounted on either side of `requireAuth`.
