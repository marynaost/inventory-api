import express, { type Express } from "express";
import type { Db } from "./shared/db/client.ts";
import { errorHandler, notFoundHandler } from "./shared/http/errors.ts";
import { healthRouter } from "./features/health/health.routes.ts";
import { authProtectedRouter, authPublicRouter, requireAuth } from "./features/auth/auth.routes.ts";
import { employeesRouter } from "./features/employees/employees.routes.ts";
import { stockRouter } from "./features/stock/stock.routes.ts";

export interface AppDeps {
  db: Db;
  jwtSecret: Uint8Array;
}

export function createApp({ db, jwtSecret }: AppDeps): Express {
  const app = express();

  app.use("/health", healthRouter(db));
  app.use("/auth", authPublicRouter({ db, jwtSecret }));

  // Everything below requires a valid token.
  // See docs/adr/0004-authentication-by-default.md.
  app.use(requireAuth({ db, jwtSecret }));
  // Before express.json(): sign-out has no body, so a malformed one must not stop it.
  app.use("/auth", authProtectedRouter({ db }));
  // After requireAuth, so a request without a token gets 401 whatever its body is.
  app.use(express.json());
  app.use("/employees", employeesRouter(db));
  app.use(stockRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
