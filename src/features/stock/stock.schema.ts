import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const UNITS_OF_MEASURE = ["pcs", "kg", "g", "l", "m"] as const;

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    // Stored trimmed.
    name: text("name").notNull(),
    // Stored trimmed and as typed; unique ignoring letter case.
    sku: text("sku").notNull(),
    unit: text("unit", { enum: UNITS_OF_MEASURE }).notNull(),
    // Milliseconds since the epoch.
    createdAt: integer("created_at").notNull(),
  },
  (table) => [uniqueIndex("products_sku_lower_unique").on(sql`lower(${table.sku})`)],
);
