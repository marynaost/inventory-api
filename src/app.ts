import express, { type Express } from "express";
import type { Db } from "./shared/db/client.ts";
import { errorHandler, notFoundHandler } from "./shared/http/errors.ts";
import { healthRouter } from "./features/health/health.routes.ts";
import { authPublicRouter } from "./features/auth/auth.routes.ts";

export interface AppDeps {
  db: Db;
  jwtSecret: Uint8Array;
}

export function createApp({ db, jwtSecret }: AppDeps): Express {
  const app = express();

  app.use(express.json());

  app.use("/health", healthRouter(db));
  app.use("/auth", authPublicRouter({ db, jwtSecret }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
