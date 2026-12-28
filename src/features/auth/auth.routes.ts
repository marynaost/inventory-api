import express, { Router, type RequestHandler } from "express";
import type { Db } from "../../shared/db/client.ts";
import { authenticate, signIn, signOut, type Authentication } from "./auth.service.ts";

declare global {
  namespace Express {
    // Set by requireAuth, so present only in handlers mounted after it.
    interface Locals extends Authentication {}
  }
}

export interface AuthRouterDeps {
  db: Db;
  jwtSecret: Uint8Array;
}

// Routes that work without a token. See docs/adr/0004-authentication-by-default.md.
export function authPublicRouter({ db, jwtSecret }: AuthRouterDeps): Router {
  const router = Router();

  router.post("/login", express.json(), async (req, res) => {
    const body: unknown = req.body;
    if (!isCredentials(body)) {
      res.status(400).json({ error: "Body must be {email, password} with string values" });
      return;
    }
    const { email, password } = body;
    const result = await signIn(db, jwtSecret, email, password);
    if (!result) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    res.json({ token: result.token, expiresAt: result.expiresAt.toISOString() });
  });

  return router;
}

// Routes that work only after requireAuth.
export function authProtectedRouter({ db }: Pick<AuthRouterDeps, "db">): Router {
  const router = Router();

  router.post("/logout", (_req, res) => {
    signOut(db, res.locals.sessionId);
    res.status(204).end();
  });

  return router;
}

// Lets a request through only with a valid token in `Authorization: Bearer <token>`.
export function requireAuth({ db, jwtSecret }: AuthRouterDeps): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +(\S+)$/i.exec(req.headers.authorization ?? "")?.[1];
    const authentication = token === undefined ? null : await authenticate(db, jwtSecret, token);
    if (authentication === null) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    res.locals.sessionId = authentication.sessionId;
    res.locals.employee = authentication.employee;
    next();
  };
}

function isCredentials(body: unknown): body is { email: string; password: string } {
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).email === "string" &&
    typeof (body as Record<string, unknown>).password === "string"
  );
}
