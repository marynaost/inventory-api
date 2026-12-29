import { eq, sql } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { products, UNITS_OF_MEASURE } from "./stock.schema.ts";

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
function byName(a: Product, b: Product): number {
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
