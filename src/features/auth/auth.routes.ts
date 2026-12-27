import { Router } from "express";
import type { Db } from "../../shared/db/client.ts";
import { signIn } from "./auth.service.ts";

export interface AuthRouterDeps {
  db: Db;
  jwtSecret: Uint8Array;
}

// Routes that work without a token. See docs/adr/0004-authentication-by-default.md.
export function authPublicRouter({ db, jwtSecret }: AuthRouterDeps): Router {
  const router = Router();

  router.post("/login", async (req, res) => {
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

function isCredentials(body: unknown): body is { email: string; password: string } {
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).email === "string" &&
    typeof (body as Record<string, unknown>).password === "string"
  );
}
