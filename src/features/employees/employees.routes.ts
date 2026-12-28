import { Router } from "express";
import type { Db } from "../../shared/db/client.ts";
import {
  createEmployee,
  EmailInUseError,
  InvalidEmployeeError,
  type NewEmployee,
} from "./employees.service.ts";

// Must be mounted after requireAuth, which sets res.locals.employee.
export function employeesRouter(db: Db): Router {
  const router = Router();

  router.post("/", async (req, res) => {
    if (res.locals.employee.role !== "admin") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const body: unknown = req.body;
    if (!isNewEmployee(body)) {
      res.status(400).json({ error: "Body must be {email, name, password, role} with string values" });
      return;
    }
    try {
      const { id, email, name, role, createdAt } = await createEmployee(db, body);
      res.status(201).json({ id, email, name, role, createdAt: createdAt.toISOString() });
    } catch (err) {
      if (err instanceof InvalidEmployeeError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof EmailInUseError) {
        res.status(409).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  return router;
}

function isNewEmployee(body: unknown): body is NewEmployee {
  if (typeof body !== "object" || body === null) {
    return false;
  }
  const { email, name, password, role } = body as Record<string, unknown>;
  return [email, name, password, role].every((value) => typeof value === "string");
}
