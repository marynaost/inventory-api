# Quantities are stored as integers in thousandths of a unit

Product quantities can be fractional (1.25 kg), with at most three decimal places. In the database every quantity is an `INTEGER` holding thousandths of the Product's Unit of measure: 1.25 kg is stored as `1250`. The API accepts and returns plain JSON numbers (`1.25`) and converts at its boundary. We chose this so that sums and the check "Stock Level ≥ Write-off quantity" are exact: floating-point sums such as 0.1 + 0.2 ≠ 0.3 could wrongly refuse or allow a Write-off at the limit.

## Rules

- The API rejects a quantity with more than three decimal places, and a non-whole quantity for a Product counted in pieces (`pcs`), with `400`.
- The API rejects a single quantity above 1,000,000,000 units with `400`, so that sums of quantities stay far inside the safe integer range.
- A Stock Level is computed in SQL as the sum of a Product's Receipts minus its Write-offs, over the integer column. It is not stored.
- Conversion between the API number and the stored integer happens in one place in the `stock` feature.

## Consequences

- Anyone reading the database by hand must divide quantities by 1000.
- Allowing more than three decimal places later needs a data migration that multiplies every stored quantity.
- The integer column can hold about 9 × 10¹² units, far beyond what a small shop holds.

## Considered options

- `REAL` columns: rejected, rounding errors make the non-negative check unreliable.
- Decimal strings in the API and database: rejected, SQLite cannot sum them exactly in SQL, and clients would have to parse strings.
