import express, { type Express } from "express";
import type { Db } from "./shared/db/client.ts";
import { errorHandler, notFoundHandler } from "./shared/http/errors.ts";
import { healthRouter } from "./features/health/health.routes.ts";

export interface AppDeps {
  db: Db;
}

export function createApp({ db }: AppDeps): Express {
  const app = express();

  app.use("/health", healthRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
