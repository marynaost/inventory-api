# 01: Products catalogue

Status: ready-for-agent

**Spec:** `.scratch/stock/spec.md`

**What to build:** A Storekeeper can add a Product with a name, a SKU and a Unit of measure, see all Products and one Product, and rename a Product. An Administrator can see Products but not change them. This ticket creates the `stock` feature and its first migration (Products without a Reorder Level).

**Blocked by:** None (can start immediately)

- [ ] `POST /products` with `{name, sku, unit}` answers `201` with `{id, name, sku, unit, reorderLevel: null, createdAt}`.
- [ ] The name is trimmed; an empty name or one longer than 200 characters gives `400`. Two Products may share a name.
- [ ] The SKU is trimmed and returned as typed; an empty SKU, one longer than 64 characters or one with spaces inside gives `400`.
- [ ] A SKU already used by another Product, ignoring letter case, gives `409`.
- [ ] `unit` must be one of `pcs`, `kg`, `g`, `l`, `m`; anything else gives `400`.
- [ ] `GET /products` answers `200` with all Products sorted by name, then by id.
- [ ] `GET /products/:id` answers `200` with the Product.
- [ ] `PATCH /products/:id` with `{name}` renames the Product and answers `200` with it.
- [ ] `PATCH` with `sku` or `unit` in the body, or with no allowed field, gives `400` and changes nothing.
- [ ] An unknown or non-integer id gives `404 {"error":"Not found"}` on `GET` and `PATCH /products/:id`.
- [ ] An Administrator gets `403` on `POST` and `PATCH`, and `200` on both `GET` endpoints.
- [ ] Every endpoint gives `401` without a token.
- [ ] Tests go through HTTP only (`createApp`, in-memory database, supertest), as in the employees tests.
