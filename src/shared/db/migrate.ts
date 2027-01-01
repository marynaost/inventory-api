import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { Db } from "./client.ts";

const migrationsFolder = fileURLToPath(new URL("../../../drizzle", import.meta.url));

export function migrateDb(db: Db): void {
  // For migrations that fold text in JavaScript: SQLite's lower() folds only ASCII letters.
  db.$client.function("unicode_lower", { deterministic: true }, (value: unknown) =>
    typeof value === "string" ? value.toLowerCase() : value,
  );
  migrate(db, { migrationsFolder });
}
