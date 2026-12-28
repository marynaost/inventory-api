# 03: Administrator adds an Employee

**What to build:** An Administrator adds a new Employee (Administrator or Storekeeper) with email, name, password and Role through the API. A Storekeeper cannot. Follow `.scratch/auth/spec.md`.

**Blocked by:** 02 (Authentication by default and sign-out)

Status: done

**Manual check:** sign in as the Administrator, create a Storekeeper with `POST /employees`, sign in as the Storekeeper, then `POST /employees` with the Storekeeper's token returns `403`.

- [x] `POST /employees` with `{email, name, password, role}` returns `201 {id, email, name, role, createdAt}`. The response never contains the password or its hash.
- [x] An Administrator can create both a Storekeeper and another Administrator, and the new Employee can sign in.
- [x] `400` for each invalid field: missing field, empty name, invalid email, password shorter than 8 or longer than 256 characters, unknown Role.
- [x] `409 {"error":"Email already in use"}` for an existing email in any letter case or with surrounding spaces.
- [x] `401` without a valid token; `403 {"error":"Forbidden"}` for a Storekeeper.
- [x] The Role check reads the Role set by `requireAuth`; the Employees feature does not import the Auth feature.
- [x] Tests go through the HTTP seam.
- [x] README: the new endpoint.
- [x] `npm test` and `npm run typecheck` pass.
