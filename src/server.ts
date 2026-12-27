import { createApp } from "./app.ts";
import { loadConfig } from "./shared/config.ts";
import { openDb } from "./shared/db/client.ts";
import { migrateDb } from "./shared/db/migrate.ts";

const config = loadConfig();
const db = openDb(config.databasePath);

migrateDb(db);

createApp({ db, jwtSecret: config.jwtSecret }).listen(config.port, () => {
  console.log(`Server listening on port ${config.port}`);
});
