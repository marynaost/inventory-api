import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { createApp } from "./app.ts";
import { loadConfig } from "./shared/config.ts";
import { openDb } from "./shared/db/client.ts";

const config = loadConfig();
const db = openDb(config.databasePath);

migrate(db, {
  migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
});

createApp({ db }).listen(config.port, () => {
  console.log(`Server listening on port ${config.port}`);
});
