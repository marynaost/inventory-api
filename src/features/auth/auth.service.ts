import { randomUUID } from "node:crypto";
import { eq, isNotNull, lte, or } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import type { Db } from "../../shared/db/client.ts";
import { findEmployeeById, verifyCredentials, type Role } from "../employees/employees.service.ts";
import { sessions } from "./auth.schema.ts";

export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;

export interface SignInResult {
  token: string;
  expiresAt: Date;
}

export interface Authentication {
  sessionId: string;
  employee: { id: number; role: Role };
}

// Returns a token for a valid email and password pair, otherwise null.
export async function signIn(
  db: Db,
  jwtSecret: Uint8Array,
  email: string,
  password: string,
): Promise<SignInResult | null> {
  const employee = await verifyCredentials(db, email, password);
  if (!employee) {
    return null;
  }

  // Whole seconds, so the session row and the token's `exp` agree exactly.
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + SESSION_LIFETIME_SECONDS;
  const sessionId = randomUUID();

  const token = await new SignJWT()
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(employee.id))
    .setJti(sessionId)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(jwtSecret);

  db.insert(sessions)
    .values({
      id: sessionId,
      employeeId: employee.id,
      createdAt: issuedAt * 1000,
      expiresAt: expiresAt * 1000,
    })
    .run();
  deleteEndedSessions(db);

  return { token, expiresAt: new Date(expiresAt * 1000) };
}

// Returns the session and its Employee if the token is still valid, otherwise null.
export async function authenticate(
  db: Db,
  jwtSecret: Uint8Array,
  token: string,
): Promise<Authentication | null> {
  const sessionId = await verifyToken(jwtSecret, token);
  if (sessionId === null) {
    return null;
  }
  const session = db.select().from(sessions).where(eq(sessions.id, sessionId)).get();
  if (!session || session.revokedAt !== null || session.expiresAt <= Date.now()) {
    return null;
  }
  // Read on every request, so a Role change or a removed Employee takes effect at once.
  const employee = findEmployeeById(db, session.employeeId);
  if (!employee) {
    return null;
  }
  return { sessionId: session.id, employee: { id: employee.id, role: employee.role } };
}

export function signOut(db: Db, sessionId: string): void {
  db.update(sessions).set({ revokedAt: Date.now() }).where(eq(sessions.id, sessionId)).run();
}

// Runs on every sign-in instead of a background job, for the sessions of all Employees.
function deleteEndedSessions(db: Db): void {
  db.delete(sessions)
    .where(or(lte(sessions.expiresAt, Date.now()), isNotNull(sessions.revokedAt)))
    .run();
}

// Returns the `jti` of a token with a valid signature and expiry, otherwise null.
async function verifyToken(jwtSecret: Uint8Array, token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecret, { algorithms: ["HS256"] });
    return payload.jti ?? null;
  } catch {
    return null;
  }
}
