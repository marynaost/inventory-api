// Creates an Employee with Role `admin`. Usage:
//   npm run admin:create -- --email <email> --name <name>
// The password is read from the terminal twice, without echo. It is never
// taken from arguments or the environment, so it stays out of shell history.
import { parseArgs } from "node:util";
import { loadDatabasePath } from "./shared/config.ts";
import { openDb } from "./shared/db/client.ts";
import { migrateDb } from "./shared/db/migrate.ts";
import {
  createEmployee,
  EmailInUseError,
  InvalidEmployeeError,
} from "./features/employees/employees.service.ts";

const USAGE = "Usage: npm run admin:create -- --email <email> --name <name>";

class UsageError extends Error {}

async function main(): Promise<void> {
  const { email, name } = parseCliArgs();

  if (!process.stdin.isTTY) {
    throw new UsageError("Run this command in an interactive terminal to enter the password.");
  }
  const password = await promptHidden("Password: ");
  const repeated = await promptHidden("Repeat password: ");
  if (password !== repeated) {
    throw new UsageError("Passwords do not match.");
  }

  const db = openDb(loadDatabasePath());
  try {
    migrateDb(db);
    const admin = await createEmployee(db, { email, name, password, role: "admin" });
    console.log(`Created Administrator ${admin.email} (id ${admin.id}).`);
  } finally {
    db.$client.close();
  }
}

function parseCliArgs(): { email: string; name: string } {
  let values;
  try {
    ({ values } = parseArgs({
      options: { email: { type: "string" }, name: { type: "string" } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (err) {
    throw new UsageError(`${(err as Error).message}\n${USAGE}`);
  }
  if (values.email === undefined || values.name === undefined) {
    throw new UsageError(USAGE);
  }
  return { email: values.email, name: values.name };
}

// Reads one line from the terminal in raw mode, so typed characters are not shown.
function promptHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();

  return new Promise((resolve, reject) => {
    let input = "";
    const finish = (action: () => void) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      action();
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          finish(() => resolve(input));
          return;
        }
        if (char === "\u0003" || char === "\u0004") {
          // Ctrl+C or Ctrl+D.
          finish(() => reject(new UsageError("Cancelled.")));
          return;
        }
        if (char === "\u007f" || char === "\b") {
          input = [...input].slice(0, -1).join("");
        } else {
          input += char;
        }
      }
    };
    stdin.on("data", onData);
  });
}

try {
  await main();
} catch (err) {
  if (err instanceof UsageError || err instanceof InvalidEmployeeError || err instanceof EmailInUseError) {
    console.error(err.message);
  } else {
    console.error(err);
  }
  process.exitCode = 1;
}
