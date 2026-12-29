# 03: Write-offs that never make a Stock Level negative

Status: done

**Spec:** `.scratch/stock/spec.md`

**What to build:** A Storekeeper can record a Write-off of a quantity of a Product, for any reason, with an optional note. A Write-off larger than the current Stock Level is refused, so a Stock Level is never negative.

**Blocked by:** 02 (Receipts and Stock Levels)

- [x] `POST /products/:id/write-offs` with `{quantity, note?}` answers `201` with the Stock Movement, `type: "write-off"`, and the Stock Level in `GET /stock-levels` goes down by the quantity.
- [x] The same quantity and note rules as for Receipts apply, with `400` on a violation.
- [x] A Write-off equal to the current Stock Level is allowed and leaves a Stock Level of `0`.
- [x] A Write-off larger than the current Stock Level, even by `0.001`, gives `409 {"error": "...", "stockLevel": <current>}`, and the Stock Level stays unchanged.
- [x] A Write-off on a Product with no Stock Movements gives `409` with `stockLevel: 0`.
- [x] Checks run in this order: invalid body `400`, unknown Product `404`, too large `409`.
- [x] Reading the Stock Level and inserting the Write-off happen in one database transaction.
- [x] An Administrator gets `403`; without a token the answer is `401`.
