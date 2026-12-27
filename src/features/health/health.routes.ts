import { Router } from "express";
import { sql } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";

export function healthRouter(db: Db): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    try {
      db.get(sql`select 1`);
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "error" });
    }
  });

  return router;
}
