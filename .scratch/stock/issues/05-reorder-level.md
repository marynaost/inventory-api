# 05: Reorder Level and needsReorder

Status: ready-for-agent

**Spec:** `.scratch/stock/spec.md`

**What to build:** A Storekeeper can give a Product an optional Reorder Level, change it or remove it. The Stock Level report marks the Products that need reordering and can list only them. This ticket adds a migration with the Reorder Level column (integer thousandths, ADR-0006).

**Blocked by:** 02 (Receipts and Stock Levels)

- [ ] `POST /products` accepts an optional `reorderLevel`; without it, the Product has `reorderLevel: null`.
- [ ] `PATCH /products/:id` accepts `reorderLevel` alone or with `name`; `reorderLevel: null` removes it.
- [ ] A Reorder Level follows the quantity rules, except that `0` is allowed: at most three decimal places, a whole number for `pcs`, not negative, at most 1,000,000,000; otherwise `400`.
- [ ] `GET /products` and `GET /products/:id` show `reorderLevel`.
- [ ] Each row of `GET /stock-levels` also has `reorderLevel` and `needsReorder`.
- [ ] `needsReorder` is `true` when the Stock Level is at or below the Reorder Level (tested at, above and below), and `false` when there is no Reorder Level, even at a Stock Level of `0`.
- [ ] `GET /stock-levels?needsReorder=true` returns only rows with `needsReorder: true`; `needsReorder=false` returns only the others; any other value gives `400`.
- [ ] An Administrator still gets `403` on `POST` and `PATCH /products/:id`.
