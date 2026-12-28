# 02: Receipts and Stock Levels

Status: ready-for-agent

**Spec:** `.scratch/stock/spec.md`

**What to build:** A Storekeeper can record a Receipt of a quantity of a Product, with an optional note. Every Employee can see the current Stock Level of all Products. This ticket adds the Stock Movements table, the quantity rules, and the single place that converts between API numbers and stored integer thousandths (ADR-0006).

**Blocked by:** 01 (Products catalogue)

- [ ] `POST /products/:id/receipts` with `{quantity, note?}` answers `201` with `{id, productId, type: "receipt", quantity, note, recordedAt, recordedBy: {id, name}}`.
- [ ] `recordedAt` is the server time; `recordedBy` is the signed-in Employee. The client cannot set either.
- [ ] The note is trimmed; an empty note is stored as `null`; more than 500 characters gives `400`.
- [ ] The quantity must be a JSON number, finite, greater than zero, at most 1,000,000,000, with at most three decimal places; otherwise `400`. `1.1` and `0.001` are accepted; `1.2345`, `0`, `-1` and `"1"` are refused.
- [ ] For a `pcs` Product, a fractional quantity such as `0.5` gives `400`.
- [ ] An unknown or non-integer Product id gives `404`.
- [ ] `GET /stock-levels` answers `200` with one row per Product, sorted by name, then by id: `{productId, name, sku, unit, stockLevel}`. A Product with no Stock Movements has `stockLevel: 0`.
- [ ] Sums are exact: Receipts of `0.1` and `0.2` give a Stock Level of `0.3`.
- [ ] The Stock Level is computed from Stock Movements, not stored.
- [ ] An Administrator gets `403` on `POST /products/:id/receipts` and `200` on `GET /stock-levels`.
- [ ] Both endpoints give `401` without a token.
