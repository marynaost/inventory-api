import { Router, type RequestHandler } from "express";
import type { Db } from "../../shared/db/client.ts";
import {
  createProduct,
  findProductById,
  InsufficientStockError,
  InvalidProductError,
  InvalidStockMovementError,
  listProducts,
  listStockLevels,
  listStockMovements,
  recordReceipt,
  recordWriteOff,
  SkuInUseError,
  updateProduct,
  type NewProduct,
  type NewStockMovement,
  type Product,
  type ProductChanges,
  type StockMovement,
} from "./stock.service.ts";

// Must be mounted after requireAuth, which sets res.locals.employee, and after express.json().
export function stockRouter(db: Db): Router {
  const router = Router();

  router.post("/products", requireStorekeeper, (req, res) => {
    const body: unknown = req.body;
    if (!isNewProduct(body)) {
      res.status(400).json({
        error: "Body must be {name, sku, unit, reorderLevel?} with string values and a number or null reorderLevel",
      });
      return;
    }
    try {
      res.status(201).json(toJson(createProduct(db, body)));
    } catch (err) {
      if (err instanceof InvalidProductError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof SkuInUseError) {
        res.status(409).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.get("/products", (_req, res) => {
    res.json(listProducts(db).map(toJson));
  });

  router.get("/products/:id", (req, res) => {
    const product = findProduct(db, req.params.id);
    if (!product) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(toJson(product));
  });

  router.patch("/products/:id", requireStorekeeper, (req, res) => {
    const product = findProduct(db, req.params.id);
    if (!product) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const body: unknown = req.body;
    if (!isObject(body)) {
      res.status(400).json({ error: "Body must be an object" });
      return;
    }
    if (Object.hasOwn(body, "sku") || Object.hasOwn(body, "unit")) {
      res.status(400).json({ error: "SKU and Unit of measure cannot be changed" });
      return;
    }
    if (!isProductChanges(body)) {
      res.status(400).json({
        error: "Body must have a string name, a number or null reorderLevel, or both",
      });
      return;
    }
    try {
      const updated = updateProduct(db, product.id, body);
      if (!updated) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.json(toJson(updated));
    } catch (err) {
      if (err instanceof InvalidProductError) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.post("/products/:id/receipts", requireStorekeeper, (req, res) => {
    const product = findProduct(db, req.params.id);
    if (!product) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const body: unknown = req.body;
    if (!isNewStockMovement(body)) {
      res.status(400).json({ error: "Body must be {quantity, note?} with a number quantity and a string note" });
      return;
    }
    try {
      const receipt = recordReceipt(db, product.id, body, res.locals.employee.id);
      if (!receipt) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.status(201).json(movementToJson(receipt));
    } catch (err) {
      if (err instanceof InvalidStockMovementError) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  // Checks the body (400) before the Product (404) and the Stock Level (409).
  // Only the pieces rule needs the Product, so it comes after the 404.
  router.post("/products/:id/write-offs", requireStorekeeper, (req, res) => {
    const body: unknown = req.body;
    if (!isNewStockMovement(body)) {
      res.status(400).json({ error: "Body must be {quantity, note?} with a number quantity and a string note" });
      return;
    }
    try {
      const writeOff = recordWriteOff(db, parseProductId(req.params.id), body, res.locals.employee.id);
      if (!writeOff) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.status(201).json(movementToJson(writeOff));
    } catch (err) {
      if (err instanceof InvalidStockMovementError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof InsufficientStockError) {
        res.status(409).json({ error: err.message, stockLevel: err.stockLevel });
        return;
      }
      throw err;
    }
  });

  router.get("/products/:id/movements", (req, res) => {
    const productId = parseProductId(req.params.id);
    const movements = productId === null ? null : listStockMovements(db, productId);
    if (!movements) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(movements.map(movementToJson));
  });

  router.get("/stock-levels", (req, res) => {
    const { needsReorder } = req.query;
    if (needsReorder !== undefined && needsReorder !== "true" && needsReorder !== "false") {
      res.status(400).json({ error: "needsReorder must be true or false" });
      return;
    }
    const filter = needsReorder === undefined ? {} : { needsReorder: needsReorder === "true" };
    res.json(listStockLevels(db, filter));
  });

  return router;
}

// Write endpoints are for Storekeepers only; checked before the body and the id.
const requireStorekeeper: RequestHandler = (_req, res, next) => {
  if (res.locals.employee.role !== "storekeeper") {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
};

// A non-integer id finds no Product, like an unknown one.
function findProduct(db: Db, id: string | string[]): Product | null {
  const number = parseProductId(id);
  return number === null ? null : findProductById(db, number);
}

// Returns null for an id that cannot name a Product.
function parseProductId(id: string | string[]): number | null {
  const number = typeof id === "string" && /^\d+$/.test(id) ? Number(id) : NaN;
  return Number.isSafeInteger(number) ? number : null;
}

function isNewProduct(body: unknown): body is NewProduct {
  if (!isObject(body)) {
    return false;
  }
  const { name, sku, unit, reorderLevel } = body;
  return [name, sku, unit].every((value) => typeof value === "string") && isReorderLevelOrMissing(reorderLevel);
}

// At least one of name and reorderLevel; the caller has already refused sku and unit.
function isProductChanges(body: Record<string, unknown>): body is Record<string, unknown> & ProductChanges {
  const { name, reorderLevel } = body;
  if (name === undefined && reorderLevel === undefined) {
    return false;
  }
  return (name === undefined || typeof name === "string") && isReorderLevelOrMissing(reorderLevel);
}

function isReorderLevelOrMissing(value: unknown): value is number | null | undefined {
  return value === undefined || value === null || typeof value === "number";
}

function isNewStockMovement(body: unknown): body is NewStockMovement {
  if (!isObject(body)) {
    return false;
  }
  const { quantity, note } = body;
  return typeof quantity === "number" && (note === undefined || note === null || typeof note === "string");
}

function isObject(body: unknown): body is Record<string, unknown> {
  return typeof body === "object" && body !== null && !Array.isArray(body);
}

function toJson({ id, name, sku, unit, reorderLevel, createdAt }: Product) {
  return { id, name, sku, unit, reorderLevel, createdAt: createdAt.toISOString() };
}

function movementToJson({ id, productId, type, quantity, note, recordedAt, recordedBy }: StockMovement) {
  return { id, productId, type, quantity, note, recordedAt: recordedAt.toISOString(), recordedBy };
}
