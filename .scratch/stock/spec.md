# Spec: Stock accounting

Status: ready-for-agent

## Problem Statement

The shop's Employees can sign in to the API, but the API knows nothing about the stock. Storekeepers cannot record which Products the shop holds, what came in and what went out, or who did it. Nobody can see how much of each Product is on hand now, how the Stock Level of one Product got where it is, or which Products are running low and need reordering. Nothing stops someone from writing off more than the shop holds.

## Solution

The API keeps a catalogue of Products (name, SKU, Unit of measure, optional Reorder Level). Storekeepers record Receipts and Write-offs against a Product; each Stock Movement records who did it and when, and can carry a note. Stock Movements are never changed or deleted: a mistake is corrected by a new, opposite Stock Movement. A Write-off larger than the current Stock Level is refused, so a Stock Level is never negative. Every Employee can see the current Stock Level of all Products, with the Products that need reordering marked and filterable, and the full movement history of any one Product.

## User Stories

### Products

1. As a Storekeeper, I want to add a Product with a name, a SKU and a Unit of measure, so that I can start recording its stock.
2. As a Storekeeper, I want to set an optional Reorder Level when I add a Product, so that the shop knows from the start when to order more.
3. As a Storekeeper, I want the API to refuse a SKU that another Product already has, ignoring letter case, so that one SKU always means one Product.
4. As a Storekeeper, I want the SKU I type to be kept as I typed it, without surrounding spaces, so that it matches the labels on the goods.
5. As a Storekeeper, I want the API to refuse a SKU with spaces inside it, or longer than 64 characters, so that SKUs stay clean codes.
6. As a Storekeeper, I want the API to refuse an empty name, or one longer than 200 characters, so that every Product has a readable name.
7. As a Storekeeper, I want surrounding spaces in a name to be removed, so that names sort and display cleanly.
8. As a Storekeeper, I want to allow two Products with the same name, so that different variants with different SKUs can share a name.
9. As a Storekeeper, I want to choose the Unit of measure from a fixed list (pcs, kg, g, l, m), so that units are consistent across Products.
10. As a Storekeeper, I want the API to refuse an unknown Unit of measure, so that typos do not create new units.
11. As a Storekeeper, I want to see a list of all Products sorted by name, so that I can find one quickly.
12. As a Storekeeper, I want to see one Product by its id, so that I can check its details.
13. As an Employee, I want a clear "not found" answer for a Product id that does not exist, so that I know I used the wrong id.
14. As a Storekeeper, I want to rename a Product, so that I can fix a typo or follow a supplier's new name.
15. As a Storekeeper, I want the API to refuse a change of SKU or Unit of measure, so that past Stock Movements keep their meaning.
16. As a Storekeeper, I want to change a Product's Reorder Level, so that I can adjust it as sales change.
17. As a Storekeeper, I want to remove a Product's Reorder Level, so that a Product the shop no longer reorders is not flagged.
18. As a Storekeeper, I want no way to delete a Product, so that its movement history is never lost.

### Quantities

19. As a Storekeeper, I want to record fractional quantities, such as 1.25 kg, so that I can track goods sold by weight, volume or length.
20. As a Storekeeper, I want the API to refuse a quantity with more than three decimal places, so that stored quantities are exact.
21. As a Storekeeper, I want the API to refuse a fractional quantity for a Product counted in pieces, so that nobody records half a piece.
22. As a Storekeeper, I want the API to refuse a zero or negative quantity in a Stock Movement, so that direction is always given by the movement type.
23. As an Employee, I want Stock Levels to be exact sums, so that 0.1 kg plus 0.2 kg shows 0.3 kg and not 0.30000000000000004 kg.
24. As a Storekeeper, I want a Reorder Level to follow the same rules as a quantity, except that zero is allowed, so that I can flag a Product only when it runs out.

### Receipts and Write-offs

25. As a Storekeeper, I want to record a Receipt of a quantity of a Product, so that its Stock Level goes up.
26. As a Storekeeper, I want to record a Write-off of a quantity of a Product, for any reason (sale, damage, loss, own use), so that its Stock Level goes down.
27. As a Storekeeper, I want to add an optional note of up to 500 characters to a Stock Movement, so that I can say why it happened or which mistake it corrects.
28. As a Storekeeper, I want the API to refuse a Write-off larger than the current Stock Level and tell me the current Stock Level, so that I can correct the quantity.
29. As a Storekeeper, I want a Write-off of exactly the current Stock Level to be allowed, so that I can write off the last of a Product.
30. As a Storekeeper, I want the time of a Stock Movement to be set by the server, so that history cannot be backdated.
31. As a Storekeeper, I want each Stock Movement to record me as the Employee who recorded it, without my having to send it, so that nobody can record in someone else's name.
32. As a Storekeeper, I want the recorded Stock Movement returned to me, so that I can confirm what was saved.
33. As a Storekeeper, I want a mistaken Stock Movement to be corrected by a new opposite one, not by editing it, so that the history shows both the mistake and its fix.
34. As a Storekeeper, I want a clear "not found" answer when I record a Stock Movement for a Product that does not exist, so that no movement is lost silently.

### Stock Levels and reordering

35. As an Employee, I want to see the current Stock Level of every Product, sorted by name, so that I know what the shop holds.
36. As an Employee, I want Products with no Stock Movements to appear with a Stock Level of zero, so that the list covers the whole catalogue.
37. As an Employee, I want each row to show the Product's SKU, name, Unit of measure and Reorder Level, so that I can read the list without looking anything up.
38. As an Employee, I want each row to say whether the Product needs reordering, that is whether its Stock Level is at or below its Reorder Level, so that I can see what to order.
39. As an Employee, I want a Product without a Reorder Level never to be marked for reordering, even at zero, so that only Products the shop reorders are flagged.
40. As an Employee, I want to list only the Products that need reordering, so that I can prepare an order quickly.

### Movement history

41. As an Employee, I want to see all Stock Movements of one Product, newest first, so that I can see how its Stock Level changed.
42. As an Employee, I want each Stock Movement in the history to show its type, quantity, note, time, and the id and name of the Employee who recorded it, so that I know who did what and when.
43. As an Employee, I want an empty history for a Product with no Stock Movements, and "not found" for a Product that does not exist, so that I can tell the two apart.

### Access

44. As an Administrator, I want to see Products, Stock Levels and movement history, so that I can oversee the stock.
45. As an Administrator, I want to be refused when I try to add or change a Product or record a Stock Movement, so that stock changes stay with Storekeepers.
46. As a shop owner, I want every stock endpoint to require sign-in, so that nobody outside the shop can read or change the stock.

## Implementation Decisions

### Module

- One new feature module, `stock`, holds Products and Stock Movements, so that a Stock Movement can have a real foreign key to its Product and the Stock Level report can join them in SQL (decided in grilling over a split into `products` and `stock`).
- `stock` depends on the `employees` feature only through its service: `employees.service` gains a function that returns the id and name of the Employees with given ids. There is no foreign key from Stock Movements to Employees, as with sessions (ADR-0002, ADR-0003).
- The `stock` router is mounted after `requireAuth` and after the JSON body parser, so every endpoint requires authentication (ADR-0004).
- Write endpoints check `res.locals.employee.role === "storekeeper"` and answer `403 {"error":"Forbidden"}` otherwise. Read endpoints are open to both Roles.

### Schema (one new migration)

- `products`: id (integer, auto-increment), name (text), sku (text, stored trimmed as typed, unique case-insensitively, for example through a unique index on its lower-case form), unit (text, one of `pcs`, `kg`, `g`, `l`, `m`), reorder level (integer thousandths, nullable), created at (milliseconds since the epoch).
- `stock_movements`: id (integer, auto-increment), product id (foreign key to `products`), type (`receipt` or `write-off`), quantity (integer thousandths, greater than zero), note (text, nullable), recorded by (Employee id, no foreign key), recorded at (milliseconds since the epoch). Index on product id.
- Quantities and Reorder Levels are integers in thousandths of the Unit of measure (ADR-0006). Conversion between the API's JSON number and the stored integer happens in one place in the `stock` feature.
- The Stock Level is never stored: it is the sum of Receipts minus the sum of Write-offs, computed in SQL.

### Quantity rules

- A quantity in a request must be a JSON number (not a string), finite, greater than zero, with at most three decimal places; for a `pcs` Product it must be a whole number. Otherwise `400`.
- The decimal-places check must not be fooled by floating point: `1.1` (1.1 × 1000 = 1100.0000000000002 in floating point) is valid, `1.2345` is not.
- A single quantity is at most 1,000,000,000 units, so that sums stay well inside the safe integer range.
- A Reorder Level follows the same rules, except that zero is allowed; `null` means no Reorder Level.

### Write-off rule

- Recording a Write-off reads the current Stock Level and inserts the Stock Movement in one database transaction. With one server process and SQLite (ADR-0001), this makes the check race-free.
- If the quantity is greater than the Stock Level, the answer is `409 {"error": "...", "stockLevel": <number>}` and nothing is recorded. A quantity equal to the Stock Level is allowed.
- The validation of the body (`400`) and the existence of the Product (`404`) are checked before the Stock Level.

### API contract

All error bodies are `{"error": "<message>"}`. All quantities in responses are JSON numbers in the Product's Unit of measure. Times are ISO 8601 strings. A non-integer or unknown Product id gives `404 {"error":"Not found"}`.

Product representation: `{id, name, sku, unit, reorderLevel, createdAt}`; `reorderLevel` is a number or `null`.

- `POST /products` (Storekeeper). Body `{name, sku, unit, reorderLevel?}`. `201` with the Product. `400` for invalid fields, `409` if the SKU is in use.
- `GET /products`. `200` with all Products sorted by name, then by id.
- `GET /products/:id`. `200` with the Product, or `404`.
- `PATCH /products/:id` (Storekeeper). Body with at least one of `name`, `reorderLevel` (`null` removes it). A body containing `sku` or `unit`, or neither allowed field, gives `400`. `200` with the updated Product.
- `POST /products/:id/receipts` and `POST /products/:id/write-offs` (Storekeeper). Body `{quantity, note?}`; the note is trimmed, an empty note is stored as `null`, more than 500 characters gives `400`. `201` with the Stock Movement.
- Stock Movement representation: `{id, productId, type, quantity, note, recordedAt, recordedBy: {id, name}}`; `type` is `"receipt"` or `"write-off"`.
- `GET /products/:id/movements`. `200` with the Product's Stock Movements, newest first (ties broken by id, highest first), or `404`.
- `GET /stock-levels`. `200` with one row per Product, sorted by name, then by id: `{productId, name, sku, unit, stockLevel, reorderLevel, needsReorder}`. `needsReorder` is true when `reorderLevel` is not `null` and `stockLevel <= reorderLevel`.
- `GET /stock-levels?needsReorder=true` returns only rows with `needsReorder: true`; `needsReorder=false` returns only the others; any other value gives `400`.
- There is no endpoint that changes or deletes a Stock Movement or deletes a Product (ADR-0005).

## Testing Decisions

- A good test exercises the API the way a client does and checks only responses: status codes, bodies, and what later requests return. It does not read tables or the stored thousandths directly, so the storage can change without breaking tests.
- One seam: `createApp` with an in-memory SQLite database and supertest, as in the existing `employees` and `auth` tests. Employees are created with `createEmployee` from the employees service and sign in through `POST /auth/login`; Products and Stock Movements are created only through HTTP.
- Time-dependent assertions (`recordedAt`, newest-first order) use vitest fake timers, as in the session cleanup test.
- The new employees service function has no separate tests; the movement history test covers it through `recordedBy`.
- Must-have cases:
  - each validation rule above, including `1.1` accepted, `1.2345` refused, `0.5` refused for `pcs`, zero and negative refused, quantities as strings refused;
  - exact sums (`0.1` + `0.2` gives a Stock Level of `0.3`);
  - Write-off equal to the Stock Level allowed, one thousandth more refused with `409` and the current Stock Level, and the Stock Level unchanged afterwards;
  - SKU uniqueness ignoring case, and the SKU returned as typed;
  - `PATCH` refusing `sku` and `unit`, and `reorderLevel: null` removing the Reorder Level;
  - `needsReorder` at, above and below the Reorder Level, with no Reorder Level, and the filter values;
  - `403` for an Administrator on every write endpoint, `200` on every read endpoint;
  - `401` without a token on every endpoint;
  - `404` for unknown and non-integer Product ids on every `/products/:id` endpoint.

## Out of Scope

- Deleting Products; changing a Product's SKU or Unit of measure.
- Changing or deleting Stock Movements; backdated Stock Movements.
- Other movement types, such as transfers or stock counts, and more than one warehouse.
- Prices, costs, suppliers, purchase orders and sales documents.
- Notifications when a Product needs reordering; history of Reorder Level changes.
- Pagination, search and filtering beyond `needsReorder`.
- Adding Units of measure other than `pcs`, `kg`, `g`, `l`, `m` (a later migration).

## Further Notes

- Domain terms are defined in `GLOSSARY.md` (Stock section). Relevant decisions: ADR-0001 (stack), ADR-0002 (feature structure), ADR-0003 (no cross-feature foreign keys), ADR-0004 (authentication by default), ADR-0005 (append-only Stock Movements), ADR-0006 (quantities in integer thousandths).
- Not decided in grilling, chosen while writing this spec: the 1,000,000,000 maximum quantity, sort tie-breaks by id, `needsReorder=false` as a filter value, an empty note stored as `null`, and `PATCH` refusing `sku`/`unit` with `400` instead of ignoring them.
