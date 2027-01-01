import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const UNITS_OF_MEASURE = ["pcs", "kg", "g", "l", "m"] as const;

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    // Stored trimmed.
    name: text("name").notNull(),
    // Stored trimmed and as typed.
    sku: text("sku").notNull(),
    // The SKU in lower case, folded in JavaScript so that non-ASCII letters fold too; unique.
    // SQLite's lower() folds only ASCII letters, so an index on lower(sku) cannot serve here.
    skuKey: text("sku_key").notNull(),
    unit: text("unit", { enum: UNITS_OF_MEASURE }).notNull(),
    // Thousandths of the Unit of measure, like a quantity; null when the Product has no Reorder Level.
    reorderLevel: integer("reorder_level"),
    // Milliseconds since the epoch.
    createdAt: integer("created_at").notNull(),
  },
  (table) => [uniqueIndex("products_sku_key_unique").on(table.skuKey)],
);

export const STOCK_MOVEMENT_TYPES = ["receipt", "write-off"] as const;

// Append-only: see docs/adr/0005-append-only-stock-movements.md.
export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    type: text("type", { enum: STOCK_MOVEMENT_TYPES }).notNull(),
    // Thousandths of the Product's Unit of measure: see docs/adr/0006-quantities-as-integer-thousandths.md.
    quantity: integer("quantity").notNull(),
    // Trimmed; null when empty.
    note: text("note"),
    // Employee id, no foreign key: see docs/adr/0002-feature-based-structure.md.
    recordedBy: integer("recorded_by").notNull(),
    // Milliseconds since the epoch.
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    index("stock_movements_product_id_idx").on(table.productId),
    check("stock_movements_quantity_positive", sql`${table.quantity} > 0`),
  ],
);
