import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const ROLES = ["admin", "storekeeper"] as const;

export const employees = sqliteTable("employees", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Stored trimmed and in lower case.
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  // Argon2id PHC string carrying salt and parameters.
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  // Milliseconds since the epoch.
  createdAt: integer("created_at").notNull(),
});
