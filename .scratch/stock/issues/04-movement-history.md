# 04: Movement history of a Product

Status: ready-for-agent

**Spec:** `.scratch/stock/spec.md`

**What to build:** Every Employee can see all Stock Movements of one Product, newest first, each with the id and name of the Employee who recorded it. The `employees` feature gains a service function that returns Employee names by id, used by `stock` (ADR-0002).

**Blocked by:** 02 (Receipts and Stock Levels)

- [ ] `GET /products/:id/movements` answers `200` with the Product's Stock Movements in the same shape as the `POST` responses.
- [ ] The order is newest first; Stock Movements with the same `recordedAt` are ordered by id, highest first. Tests control time with vitest fake timers.
- [ ] Each Stock Movement shows `recordedBy: {id, name}` of the Employee who recorded it, also when different Storekeepers recorded them.
- [ ] A Product with no Stock Movements gives `200` with an empty list.
- [ ] An unknown or non-integer Product id gives `404`.
- [ ] An Administrator gets `200`; without a token the answer is `401`.
- [ ] The new employees service function is covered through this endpoint, with no separate tests.
- [ ] If ticket 03 is done, a test shows a Write-off in the history; otherwise Receipts are enough.
