import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// One row per issued token. Timestamps are milliseconds since the epoch.
export const sessions = sqliteTable(
  "sessions",
  {
    // Equal to the token's `jti`.
    id: text("id").primaryKey(),
    // No foreign key to employees: see docs/adr/0003-jwt-with-server-sessions.md.
    employeeId: integer("employee_id").notNull(),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    revokedAt: integer("revoked_at"),
  },
  (table) => [index("sessions_employee_id_idx").on(table.employeeId)],
);
