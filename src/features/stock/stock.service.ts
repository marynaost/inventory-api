import { eq, sql } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { findEmployeeNames } from "../employees/employees.service.ts";
import { products, STOCK_MOVEMENT_TYPES, stockMovements, UNITS_OF_MEASURE } from "./stock.schema.ts";

export type UnitOfMeasure = (typeof UNITS_OF_MEASURE)[number];

export interface Product {
  id: number;
  name: string;
  sku: string;
  unit: UnitOfMeasure;
  reorderLevel: number | null;
  createdAt: Date;
}

export interface NewProduct {
  name: string;
  sku: string;
  unit: string;
}

export class InvalidProductError extends Error {}

export class SkuInUseError extends Error {
  constructor() {
    super("SKU already in use");
  }
}

const NAME_MAX_CHARS = 200;
const SKU_MAX_CHARS = 64;

// Throws InvalidProductError for invalid input and SkuInUseError for a taken SKU.
export function createProduct(db: Db, input: NewProduct): Product {
  const name = normalizeName(input.name);
  const sku = input.sku.trim();
  const skuChars = [...sku].length;

  if (skuChars === 0 || skuChars > SKU_MAX_CHARS) {
    throw new InvalidProductError(`SKU must be 1 to ${SKU_MAX_CHARS} characters`);
  }
  if (/\s/.test(sku)) {
    throw new InvalidProductError("SKU must not contain spaces");
  }
  if (!isUnitOfMeasure(input.unit)) {
    throw new InvalidProductError(`Unit of measure must be one of: ${UNITS_OF_MEASURE.join(", ")}`);
  }

  // The check and the insert run synchronously, with no await between them,
  // so no other request can insert the same SKU in between.
  // It compares with SQLite's lower(), like the unique index, which folds only ASCII letters.
  const taken = db
    .select({ id: products.id })
    .from(products)
    .where(sql`lower(${products.sku}) = lower(${sku})`)
    .get();
  if (taken) {
    throw new SkuInUseError();
  }
  const row = db
    .insert(products)
    .values({ name, sku, unit: input.unit, createdAt: Date.now() })
    .returning()
    .get();
  return toProduct(row);
}

// Returns the renamed Product, or null if there is none with this id.
// Throws InvalidProductError for an invalid name.
export function renameProduct(db: Db, id: number, newName: string): Product | null {
  const name = normalizeName(newName);
  const row = db.update(products).set({ name }).where(eq(products.id, id)).returning().get();
  return row ? toProduct(row) : null;
}

// Returns the name trimmed, or throws InvalidProductError.
function normalizeName(input: string): string {
  const name = input.trim();
  const chars = [...name].length;
  if (chars === 0 || chars > NAME_MAX_CHARS) {
    throw new InvalidProductError(`Name must be 1 to ${NAME_MAX_CHARS} characters`);
  }
  return name;
}

function isUnitOfMeasure(value: string): value is UnitOfMeasure {
  return (UNITS_OF_MEASURE as readonly string[]).includes(value);
}

// Sorted by name ignoring letter case, then by id.
export function listProducts(db: Db): Product[] {
  return db.select().from(products).all().map(toProduct).sort(byName);
}

// Compares in code, not in SQL: SQLite's NOCASE and lower() fold only ASCII letters.
function byName(a: { id: number; name: string }, b: { id: number; name: string }): number {
  const nameA = a.name.toLowerCase();
  const nameB = b.name.toLowerCase();
  if (nameA !== nameB) {
    return nameA < nameB ? -1 : 1;
  }
  return a.id - b.id;
}

export function findProductById(db: Db, id: number): Product | null {
  const row = db.select().from(products).where(eq(products.id, id)).get();
  return row ? toProduct(row) : null;
}

function toProduct(row: typeof products.$inferSelect): Product {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    unit: row.unit,
    // The Reorder Level column comes with ticket 05.
    reorderLevel: null,
    createdAt: new Date(row.createdAt),
  };
}

// Stock Movements

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export interface StockMovement {
  id: number;
  productId: number;
  type: StockMovementType;
  quantity: number;
  note: string | null;
  recordedAt: Date;
  recordedBy: { id: number; name: string };
}

export interface NewStockMovement {
  quantity: number;
  note?: string | null;
}

export class InvalidStockMovementError extends Error {}

const NOTE_MAX_CHARS = 500;

// Returns the recorded Receipt, or null if there is no Product with this id.
// Throws InvalidStockMovementError for invalid input.
export function recordReceipt(
  db: Db,
  productId: number,
  input: NewStockMovement,
  recordedById: number,
): StockMovement | null {
  const product = findProductById(db, productId);
  if (!product) {
    return null;
  }
  const quantity = toThousandths(input.quantity, product.unit);
  const note = normalizeNote(input.note);
  const row = db
    .insert(stockMovements)
    .values({
      productId,
      type: "receipt",
      quantity,
      note,
      recordedBy: recordedById,
      recordedAt: Date.now(),
    })
    .returning()
    .get();
  return toStockMovement(db, row);
}

// Returns the note trimmed, or null if it is missing or empty. Throws InvalidStockMovementError.
function normalizeNote(input: string | null | undefined): string | null {
  const note = input?.trim() ?? "";
  if ([...note].length > NOTE_MAX_CHARS) {
    throw new InvalidStockMovementError(`Note must be at most ${NOTE_MAX_CHARS} characters`);
  }
  return note === "" ? null : note;
}

function toStockMovement(db: Db, row: typeof stockMovements.$inferSelect): StockMovement {
  const [recordedBy] = findEmployeeNames(db, [row.recordedBy]);
  if (!recordedBy) {
    throw new Error(`Employee ${row.recordedBy} of Stock Movement ${row.id} not found`);
  }
  return {
    id: row.id,
    productId: row.productId,
    type: row.type,
    quantity: fromThousandths(row.quantity),
    note: row.note,
    recordedAt: new Date(row.recordedAt),
    recordedBy,
  };
}

// Stock Levels

export interface StockLevel {
  productId: number;
  name: string;
  sku: string;
  unit: UnitOfMeasure;
  stockLevel: number;
}

// One row per Product, sorted like listProducts. The Stock Level is summed in SQL over thousandths, so it is exact.
export function listStockLevels(db: Db): StockLevel[] {
  return db
    .select({
      productId: products.id,
      name: products.name,
      sku: products.sku,
      unit: products.unit,
      stockLevel: sql<number>`coalesce(sum(case ${stockMovements.type}
        when 'receipt' then ${stockMovements.quantity}
        when 'write-off' then -${stockMovements.quantity}
      end), 0)`,
    })
    .from(products)
    .leftJoin(stockMovements, eq(stockMovements.productId, products.id))
    .groupBy(products.id)
    .all()
    .map((row) => ({ ...row, stockLevel: fromThousandths(row.stockLevel) }))
    .sort((a, b) => byName({ id: a.productId, name: a.name }, { id: b.productId, name: b.name }));
}

// Quantities: the only place that converts between API numbers and stored thousandths.
// See docs/adr/0006-quantities-as-integer-thousandths.md.

const THOUSANDTHS_PER_UNIT = 1000;
// Keeps every sum of quantities far inside the safe integer range.
const MAX_QUANTITY = 1_000_000_000;

// Returns a quantity greater than zero in thousandths, or throws InvalidStockMovementError.
function toThousandths(quantity: number, unit: UnitOfMeasure): number {
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) {
    throw new InvalidStockMovementError(`Quantity must be greater than 0 and at most ${MAX_QUANTITY}`);
  }
  const thousandths = Math.round(quantity * THOUSANDTHS_PER_UNIT);
  // Compares the numbers back, not the product with an integer: 1.1 * 1000 is 1100.0000000000002.
  // thousandths / 1000 is the number nearest to the decimal with three places,
  // so it equals the quantity exactly when the quantity has at most three decimal places.
  if (fromThousandths(thousandths) !== quantity) {
    throw new InvalidStockMovementError("Quantity must have at most three decimal places");
  }
  if (unit === "pcs" && thousandths % THOUSANDTHS_PER_UNIT !== 0) {
    throw new InvalidStockMovementError("Quantity in pieces must be a whole number");
  }
  return thousandths;
}

function fromThousandths(thousandths: number): number {
  return thousandths / THOUSANDTHS_PER_UNIT;
}
