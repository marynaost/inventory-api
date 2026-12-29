import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { employees, ROLES } from "./employees.schema.ts";

export type Role = (typeof ROLES)[number];

export interface Employee {
  id: number;
  email: string;
  name: string;
  role: Role;
  createdAt: Date;
}

export interface NewEmployee {
  email: string;
  name: string;
  password: string;
  role: string;
}

export class InvalidEmployeeError extends Error {}

export class EmailInUseError extends Error {
  constructor() {
    super("Email already in use");
  }
}

const PASSWORD_MIN_CHARS = 8;
const PASSWORD_MAX_CHARS = 256;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Throws InvalidEmployeeError for invalid input and EmailInUseError for a taken email.
export async function createEmployee(db: Db, input: NewEmployee): Promise<Employee> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  const passwordChars = [...input.password].length;

  if (!EMAIL_PATTERN.test(email)) {
    throw new InvalidEmployeeError("Invalid email");
  }
  if (name === "") {
    throw new InvalidEmployeeError("Name must not be empty");
  }
  if (passwordChars < PASSWORD_MIN_CHARS || passwordChars > PASSWORD_MAX_CHARS) {
    throw new InvalidEmployeeError(
      `Password must be ${PASSWORD_MIN_CHARS} to ${PASSWORD_MAX_CHARS} characters`,
    );
  }
  if (!isRole(input.role)) {
    throw new InvalidEmployeeError(`Role must be one of: ${ROLES.join(", ")}`);
  }

  const passwordHash = await hashPassword(input.password);

  // The check and the insert run synchronously, with no await between them,
  // so no other request can insert the same email in between.
  if (findRowByEmail(db, email)) {
    throw new EmailInUseError();
  }
  const row = db
    .insert(employees)
    .values({ email, name, passwordHash, role: input.role, createdAt: Date.now() })
    .returning()
    .get();
  return toEmployee(row);
}

export function findEmployeeById(db: Db, id: number): Employee | null {
  const row = db.select().from(employees).where(eq(employees.id, id)).get();
  return row ? toEmployee(row) : null;
}

// Returns the id and name of each existing Employee among the given ids, in no particular order.
export function findEmployeeNames(db: Db, ids: readonly number[]): { id: number; name: string }[] {
  if (ids.length === 0) {
    return [];
  }
  return db
    .select({ id: employees.id, name: employees.name })
    .from(employees)
    .where(inArray(employees.id, [...ids]))
    .all();
}

// Returns the Employee for a matching email and password, otherwise null.
export async function verifyCredentials(
  db: Db,
  email: string,
  password: string,
): Promise<Employee | null> {
  const row = findRowByEmail(db, normalizeEmail(email));
  if (!row) {
    // Hash anyway so an unknown email takes as long as a wrong password.
    await verifyPassword(password, await getDummyHash());
    return null;
  }
  return (await verifyPassword(password, row.passwordHash)) ? toEmployee(row) : null;
}

function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

function findRowByEmail(db: Db, email: string) {
  return db.select().from(employees).where(eq(employees.email, email)).get();
}

function toEmployee(row: typeof employees.$inferSelect): Employee {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: new Date(row.createdAt),
  };
}

// Password hashing: Argon2id, OWASP parameters, PHC string format
// `$argon2id$v=19$m=<KiB>,t=<passes>,p=<parallelism>$<salt>$<hash>` (base64, no padding).

const argon2Async = promisify(argon2);

const HASH_PARAMS = { memory: 19 * 1024, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const TAG_BYTES = 32;

let dummyHash: Promise<string> | undefined;

function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("dummy password for unknown emails");
  return dummyHash;
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const { memory, passes, parallelism } = HASH_PARAMS;
  const hash = await argon2Async("argon2id", {
    message: password,
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: TAG_BYTES,
  });
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(stored);
  if (!match) {
    throw new Error("Unsupported password hash format");
  }
  const [, memory, passes, parallelism, salt, hash] = match;
  const expected = Buffer.from(hash, "base64");
  const actual = await argon2Async("argon2id", {
    message: password,
    nonce: Buffer.from(salt, "base64"),
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expected.length,
  });
  return timingSafeEqual(actual, expected);
}

function b64(bytes: Buffer): string {
  return bytes.toString("base64").replace(/=+$/, "");
}
