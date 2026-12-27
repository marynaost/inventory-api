import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import type { Db } from "../../shared/db/client.ts";
import { verifyCredentials } from "../employees/employees.service.ts";
import { sessions } from "./auth.schema.ts";

export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;

export interface SignInResult {
  token: string;
  expiresAt: Date;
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

  return { token, expiresAt: new Date(expiresAt * 1000) };
}
