import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../../app.ts";
import { openDb, type Db } from "../../shared/db/client.ts";
import { migrateDb } from "../../shared/db/migrate.ts";
import { createEmployee } from "../employees/employees.service.ts";

const jwtSecret = new TextEncoder().encode("test-secret-test-secret-test-secret");

const storekeeper = {
  email: "keeper@shop.test",
  name: "Store Keeper",
  password: "keeper password",
  role: "storekeeper",
};
const administrator = {
  email: "owner@shop.test",
  name: "Shop Owner",
  password: "owner password",
  role: "admin",
};

const flour = { name: "Flour", sku: "FL-001", unit: "kg" };

const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

let db: Db;
let app: Express;
let keeperId: number;
let keeperToken: string;
let adminToken: string;

beforeEach(async () => {
  db = openDb(":memory:");
  migrateDb(db);
  app = createApp({ db, jwtSecret });
  keeperId = (await createEmployee(db, storekeeper)).id;
  await createEmployee(db, administrator);
  keeperToken = await getToken(storekeeper);
  adminToken = await getToken(administrator);
});

async function getToken({ email, password }: { email: string; password: string }): Promise<string> {
  const res = await request(app).post("/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.token;
}

function postProduct(body?: unknown, token = keeperToken) {
  return request(app).post("/products").set("Authorization", `Bearer ${token}`).send(body as object);
}

function getProducts(token = keeperToken) {
  return request(app).get("/products").set("Authorization", `Bearer ${token}`);
}

function getProduct(id: number | string, token = keeperToken) {
  return request(app).get(`/products/${id}`).set("Authorization", `Bearer ${token}`);
}

function patchProduct(id: number | string, body?: unknown, token = keeperToken) {
  return request(app).patch(`/products/${id}`).set("Authorization", `Bearer ${token}`).send(body as object);
}

async function addProduct(body: object): Promise<{ id: number }> {
  const res = await postProduct(body);
  expect(res.status).toBe(201);
  return res.body;
}

describe("POST /products", () => {
  it("lets a Storekeeper add a Product and answers with it", async () => {
    const res = await postProduct(flour);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      name: "Flour",
      sku: "FL-001",
      unit: "kg",
      reorderLevel: null,
      createdAt: expect.stringMatching(ISO_TIME),
    });
  });

  it("trims the name and the SKU, and keeps the SKU's letter case", async () => {
    const res = await postProduct({ name: "  Rye Flour ", sku: " Fl-Rye-01  ", unit: "kg" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Rye Flour", sku: "Fl-Rye-01" });
    expect((await getProduct(res.body.id)).body).toMatchObject({ name: "Rye Flour", sku: "Fl-Rye-01" });
  });

  it("lets two Products share a name", async () => {
    await addProduct(flour);

    const res = await postProduct({ ...flour, sku: "FL-002" });

    expect(res.status).toBe(201);
  });

  it.each([
    ["the same form", "FL-001"],
    ["another letter case", "fl-001"],
    ["surrounding spaces", "  Fl-001 "],
  ])("returns 409 for a SKU already in use, given in %s, and adds nothing", async (_label, sku) => {
    const existing = await addProduct(flour);

    const res = await postProduct({ name: "Other Flour", sku, unit: "g" });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "SKU already in use" });
    expect((await getProducts()).body).toEqual([existing]);
  });

  it("returns 409 for a Cyrillic SKU already in use in another letter case, and adds nothing", async () => {
    const existing = await addProduct({ ...flour, sku: "аб-1" });

    const res = await postProduct({ name: "Other Flour", sku: "АБ-1", unit: "g" });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "SKU already in use" });
    expect((await getProducts()).body).toEqual([existing]);
  });

  it.each(["pcs", "kg", "g", "l", "m"])("accepts the Unit of measure %s", async (unit) => {
    const res = await postProduct({ ...flour, unit });

    expect(res.status).toBe(201);
    expect(res.body.unit).toBe(unit);
  });

  it.each([
    ["a name of 200 characters", { name: "x".repeat(200) }],
    ["a name of 200 characters outside the Basic Multilingual Plane", { name: "🌾".repeat(200) }],
    ["a SKU of 64 characters", { sku: "x".repeat(64) }],
  ])("accepts %s", async (_label, override) => {
    const res = await postProduct({ ...flour, ...override });

    expect(res.status).toBe(201);
  });

  it.each([
    ["no body", undefined],
    ["an array", [flour]],
    ["a missing name", { ...flour, name: undefined }],
    ["a missing SKU", { ...flour, sku: undefined }],
    ["a missing Unit of measure", { ...flour, unit: undefined }],
    ["a non-string name", { ...flour, name: 42 }],
    ["a non-string SKU", { ...flour, sku: 1001 }],
    ["an empty name", { ...flour, name: "" }],
    ["a name of only spaces", { ...flour, name: "   " }],
    ["a name of 201 characters", { ...flour, name: "x".repeat(201) }],
    ["an empty SKU", { ...flour, sku: "" }],
    ["a SKU of only spaces", { ...flour, sku: "   " }],
    ["a SKU of 65 characters", { ...flour, sku: "x".repeat(65) }],
    ["a SKU with a space inside", { ...flour, sku: "FL 001" }],
    ["a SKU with a tab inside", { ...flour, sku: "FL\t001" }],
    ["an unknown Unit of measure", { ...flour, unit: "lb" }],
    ["a Unit of measure in another letter case", { ...flour, unit: "KG" }],
    ["a Unit of measure with spaces", { ...flour, unit: " kg " }],
  ])("returns 400 for %s and adds nothing", async (_label, body) => {
    const res = await postProduct(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getProducts()).body).toEqual([]);
  });
});

describe("GET /products/:id", () => {
  it("answers with the Product", async () => {
    const created = await addProduct(flour);

    const res = await getProduct(created.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(created);
  });

  it.each([
    ["an unknown id", "999"],
    ["a non-integer id", "abc"],
    ["a fractional id", "1.5"],
    ["a negative id", "-1"],
    ["an id beyond the safe integer range", "99999999999999999999"],
  ])("returns 404 for %s", async (_label, id) => {
    await addProduct(flour);

    const res = await getProduct(id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

describe("GET /products", () => {
  it("answers with an empty list when there are no Products", async () => {
    const res = await getProducts();

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("answers with all Products sorted by name, then by id", async () => {
    const sugar = await addProduct({ name: "Sugar", sku: "SU-1", unit: "kg" });
    const flourA = await addProduct({ name: "Flour", sku: "FL-1", unit: "kg" });
    const flourB = await addProduct({ name: "Flour", sku: "FL-2", unit: "g" });
    const apples = await addProduct({ name: "Apples", sku: "AP-1", unit: "pcs" });

    const res = await getProducts();

    expect(res.status).toBe(200);
    expect(res.body).toEqual([apples, flourA, flourB, sugar]);
  });

  it("sorts names ignoring letter case, also outside the Latin alphabet", async () => {
    const cherry = await addProduct({ name: "cherry", sku: "CH-1", unit: "kg" });
    const yabluka = await addProduct({ name: "Яблука", sku: "YA-1", unit: "kg" });
    const flourUpper = await addProduct({ name: "Flour", sku: "FL-1", unit: "kg" });
    const banan = await addProduct({ name: "банан", sku: "BA-1", unit: "kg" });
    const apple = await addProduct({ name: "Apple", sku: "AP-1", unit: "pcs" });
    const flourLower = await addProduct({ name: "flour", sku: "FL-2", unit: "kg" });

    const res = await getProducts();

    expect(res.status).toBe(200);
    expect(res.body).toEqual([apple, cherry, flourUpper, flourLower, banan, yabluka]);
  });
});

describe("PATCH /products/:id", () => {
  it("renames the Product, trimming the name, and answers with it", async () => {
    const created = await addProduct(flour);

    const res = await patchProduct(created.id, { name: "  Wheat Flour " });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...created, name: "Wheat Flour" });
    expect((await getProduct(created.id)).body).toEqual({ ...created, name: "Wheat Flour" });
  });

  it("allows a name another Product already has", async () => {
    await addProduct({ name: "Sugar", sku: "SU-1", unit: "kg" });
    const created = await addProduct(flour);

    const res = await patchProduct(created.id, { name: "Sugar" });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Sugar");
  });

  it.each([
    ["no body", undefined],
    ["an array", [{ name: "Wheat Flour" }]],
    ["an empty object", {}],
    ["no allowed field", { colour: "white" }],
    ["a non-string name", { name: 42 }],
    ["a null name", { name: null }],
    ["an empty name", { name: "  " }],
    ["a name of 201 characters", { name: "x".repeat(201) }],
    ["a SKU", { sku: "FL-002" }],
    ["a Unit of measure", { unit: "g" }],
    ["a name and a SKU", { name: "Wheat Flour", sku: "FL-002" }],
    ["a name and a Unit of measure", { name: "Wheat Flour", unit: "g" }],
    ["a name and the same SKU", { name: "Wheat Flour", sku: "FL-001" }],
  ])("returns 400 for %s and changes nothing", async (_label, body) => {
    const created = await addProduct(flour);

    const res = await patchProduct(created.id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getProduct(created.id)).body).toEqual(created);
  });

  it.each([
    ["an unknown id", "999"],
    ["a non-integer id", "abc"],
    ["a fractional id", "1.5"],
  ])("returns 404 for %s", async (_label, id) => {
    await addProduct(flour);

    const res = await patchProduct(id, { name: "Wheat Flour" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

describe("stock access", () => {
  it("lets an Administrator see Stock Levels", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 2);

    const res = await getStockLevels(adminToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([expect.objectContaining({ productId: product.id, stockLevel: 2 })]);
  });

  it("returns 403 to an Administrator who records a Receipt, even with an invalid body or id, and records nothing", async () => {
    const product = await addProduct(flour);

    for (const [id, body] of [
      [product.id, { quantity: 1 }],
      [product.id, {}],
      [999, { quantity: 1 }],
    ] as const) {
      const res = await postReceipt(id, body, adminToken);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Forbidden" });
    }
    await expectNothingRecorded();
  });

  it("returns 403 to an Administrator who records a Write-off, even with an invalid body or id, and records nothing", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 5);

    for (const [id, body] of [
      [product.id, { quantity: 1 }],
      [product.id, { quantity: 6 }],
      [product.id, {}],
      [999, { quantity: 1 }],
    ] as const) {
      const res = await postWriteOff(id, body, adminToken);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Forbidden" });
    }
    await expectStockLevel(5);
  });

  it("returns 401 on every stock endpoint without a valid token, and records nothing", async () => {
    const product = await addProduct(flour);

    for (const token of [undefined, "not-a-token"]) {
      const auth = (req: request.Test) => (token === undefined ? req : req.set("Authorization", `Bearer ${token}`));
      for (const res of [
        await auth(request(app).post(`/products/${product.id}/receipts`)).send({ quantity: 1 }),
        await auth(request(app).post(`/products/${product.id}/write-offs`)).send({ quantity: 1 }),
        await auth(request(app).get("/stock-levels")),
        await auth(request(app).get(`/products/${product.id}/movements`)),
      ]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ error: "Unauthorized" });
      }
    }
    await expectNothingRecorded();
  });
});

describe("access", () => {
  it("lets an Administrator see Products", async () => {
    const created = await addProduct(flour);

    const list = await getProducts(adminToken);
    const one = await getProduct(created.id, adminToken);

    expect(list.status).toBe(200);
    expect(list.body).toEqual([created]);
    expect(one.status).toBe(200);
    expect(one.body).toEqual(created);
  });

  it("returns 403 to an Administrator who adds a Product, even with an invalid body, and adds nothing", async () => {
    for (const body of [flour, { ...flour, reorderLevel: 2 }, {}]) {
      const res = await postProduct(body, adminToken);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Forbidden" });
    }
    expect((await getProducts()).body).toEqual([]);
  });

  it("returns 403 to an Administrator who changes a Product, even with an invalid body, and changes nothing", async () => {
    const created = await addProduct({ ...flour, reorderLevel: 1 });

    for (const body of [{ name: "Wheat Flour" }, { reorderLevel: 2 }, { reorderLevel: null }, {}]) {
      const res = await patchProduct(created.id, body, adminToken);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Forbidden" });
    }
    expect((await getProduct(created.id)).body).toEqual(created);
  });

  it("returns 401 on every endpoint without a valid token, and changes nothing", async () => {
    const created = await addProduct(flour);
    const path = `/products/${created.id}`;

    for (const token of [undefined, "not-a-token"]) {
      const auth = (req: request.Test) => (token === undefined ? req : req.set("Authorization", `Bearer ${token}`));
      for (const res of [
        await auth(request(app).post("/products")).send({ ...flour, sku: "FL-002" }),
        await auth(request(app).get("/products")),
        await auth(request(app).get(path)),
        await auth(request(app).patch(path)).send({ name: "Wheat Flour" }),
      ]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ error: "Unauthorized" });
      }
    }
    expect((await getProducts()).body).toEqual([created]);
  });
});

function postReceipt(productId: number | string, body?: unknown, token = keeperToken) {
  return request(app)
    .post(`/products/${productId}/receipts`)
    .set("Authorization", `Bearer ${token}`)
    .send(body as object);
}

function postWriteOff(productId: number | string, body?: unknown, token = keeperToken) {
  return request(app)
    .post(`/products/${productId}/write-offs`)
    .set("Authorization", `Bearer ${token}`)
    .send(body as object);
}

function getStockLevels(token = keeperToken) {
  return request(app).get("/stock-levels").set("Authorization", `Bearer ${token}`);
}

// For tests with exactly one Product.
async function expectStockLevel(stockLevel: number): Promise<void> {
  expect((await getStockLevels()).body).toEqual([expect.objectContaining({ stockLevel })]);
}

async function expectNothingRecorded(): Promise<void> {
  await expectStockLevel(0);
}

async function addReceipt(productId: number, quantity: number): Promise<void> {
  const res = await postReceipt(productId, { quantity });
  expect(res.status).toBe(201);
}

describe("POST /products/:id/receipts", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("records a Receipt by the signed-in Storekeeper at the server time and answers with it", async () => {
    const product = await addProduct(flour);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-04T05:06:07.089Z") });

    const res = await postReceipt(product.id, { quantity: 1.25, note: "From the mill" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      productId: product.id,
      type: "receipt",
      quantity: 1.25,
      note: "From the mill",
      recordedAt: "2026-03-04T05:06:07.089Z",
      recordedBy: { id: keeperId, name: "Store Keeper" },
    });
  });

  it.each([
    ["a whole quantity", 3, 3],
    ["a quantity with three decimal places", 1.125, 1.125],
    ["a quantity that is inexact in floating point", 1.1, 1.1],
    ["the smallest quantity", 0.001, 0.001],
    ["the largest quantity", 1_000_000_000, 1_000_000_000],
    ["the largest quantity with decimals", 999_999_999.999, 999_999_999.999],
  ])("accepts %s", async (_label, quantity, expected) => {
    const product = await addProduct(flour);

    const res = await postReceipt(product.id, { quantity });

    expect(res.status).toBe(201);
    expect(res.body.quantity).toBe(expected);
  });

  it("accepts a whole quantity for a Product counted in pieces", async () => {
    const product = await addProduct({ name: "Eggs", sku: "EG-1", unit: "pcs" });

    const res = await postReceipt(product.id, { quantity: 12 });

    expect(res.status).toBe(201);
    expect(res.body.quantity).toBe(12);
  });

  it.each([
    ["no note", {}, null],
    ["a null note", { note: null }, null],
    ["an empty note", { note: "" }, null],
    ["a note of only spaces", { note: "   " }, null],
    ["a note with surrounding spaces", { note: "  Late delivery " }, "Late delivery"],
    ["a note of 500 characters", { note: "x".repeat(500) }, "x".repeat(500)],
    ["a note of 500 characters outside the Basic Multilingual Plane", { note: "🌾".repeat(500) }, "🌾".repeat(500)],
    ["a note of 500 characters after trimming", { note: ` ${"x".repeat(500)} ` }, "x".repeat(500)],
  ])("accepts %s", async (_label, override, expected) => {
    const product = await addProduct(flour);

    const res = await postReceipt(product.id, { quantity: 1, ...override });

    expect(res.status).toBe(201);
    expect(res.body.note).toBe(expected);
  });

  it.each([
    ["no body", undefined],
    ["an array", [{ quantity: 1 }]],
    ["a missing quantity", { note: "Late" }],
    ["a quantity as a string", { quantity: "1" }],
    ["a null quantity", { quantity: null }],
    ["a zero quantity", { quantity: 0 }],
    ["a negative quantity", { quantity: -1 }],
    ["a quantity with four decimal places", { quantity: 1.2345 }],
    ["a quantity below one thousandth", { quantity: 0.0001 }],
    ["a quantity above the largest", { quantity: 1_000_000_000.001 }],
    ["a huge quantity", { quantity: 1e300 }],
    ["a non-string note", { quantity: 1, note: 42 }],
    ["a note of 501 characters", { quantity: 1, note: "x".repeat(501) }],
  ])("returns 400 for %s and records nothing", async (_label, body) => {
    const product = await addProduct(flour);

    const res = await postReceipt(product.id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    await expectNothingRecorded();
  });

  it("returns 400 for a fractional quantity of a Product counted in pieces and records nothing", async () => {
    const product = await addProduct({ name: "Eggs", sku: "EG-1", unit: "pcs" });

    const res = await postReceipt(product.id, { quantity: 0.5 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    await expectNothingRecorded();
  });

  it("ignores a time and an Employee sent by the client", async () => {
    const product = await addProduct(flour);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-04T05:06:07.089Z") });

    const res = await postReceipt(product.id, {
      quantity: 1,
      recordedAt: "2020-01-01T00:00:00.000Z",
      recordedBy: { id: keeperId + 1, name: "Someone Else" },
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      recordedAt: "2026-03-04T05:06:07.089Z",
      recordedBy: { id: keeperId, name: "Store Keeper" },
    });
  });

  it("adds each Receipt to the Stock Level", async () => {
    const product = await addProduct(flour);

    await addReceipt(product.id, 1.5);
    await addReceipt(product.id, 2);

    expect((await getStockLevels()).body).toEqual([expect.objectContaining({ stockLevel: 3.5 })]);
  });

  it.each([
    ["an unknown id", "999"],
    ["a non-integer id", "abc"],
    ["a fractional id", "1.5"],
  ])("returns 404 for %s", async (_label, id) => {
    await addProduct(flour);

    const res = await postReceipt(id, { quantity: 1 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

describe("GET /stock-levels", () => {
  it("answers with an empty list when there are no Products", async () => {
    const res = await getStockLevels();

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("answers with every Product sorted by name, then by id, with a Stock Level of 0 when it has no Stock Movements", async () => {
    const sugar = await addProduct({ name: "Sugar", sku: "SU-1", unit: "kg" });
    const flourA = await addProduct({ name: "flour", sku: "FL-1", unit: "kg" });
    const flourB = await addProduct({ name: "Flour", sku: "FL-2", unit: "g" });
    const eggs = await addProduct({ name: "Eggs", sku: "EG-1", unit: "pcs" });
    await addReceipt(sugar.id, 2.5);
    await addReceipt(eggs.id, 10);

    const res = await getStockLevels();

    expect(res.status).toBe(200);
    const noReorder = { reorderLevel: null, needsReorder: false };
    expect(res.body).toEqual([
      { productId: eggs.id, name: "Eggs", sku: "EG-1", unit: "pcs", stockLevel: 10, ...noReorder },
      { productId: flourA.id, name: "flour", sku: "FL-1", unit: "kg", stockLevel: 0, ...noReorder },
      { productId: flourB.id, name: "Flour", sku: "FL-2", unit: "g", stockLevel: 0, ...noReorder },
      { productId: sugar.id, name: "Sugar", sku: "SU-1", unit: "kg", stockLevel: 2.5, ...noReorder },
    ]);
  });

  it("sums Receipts exactly", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 0.1);
    await addReceipt(product.id, 0.2);

    const res = await getStockLevels();

    expect(res.body).toEqual([expect.objectContaining({ productId: product.id, stockLevel: 0.3 })]);
  });

  it("sums the largest quantities exactly", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 999_999_999.999);
    await addReceipt(product.id, 0.001);
    await addReceipt(product.id, 1_000_000_000);

    const res = await getStockLevels();

    expect(res.body).toEqual([expect.objectContaining({ stockLevel: 2_000_000_000 })]);
  });

  it("follows a renamed Product", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 1);
    await patchProduct(product.id, { name: "Wheat Flour" });

    const res = await getStockLevels();

    expect(res.body).toEqual([expect.objectContaining({ name: "Wheat Flour", stockLevel: 1 })]);
  });
});

describe("POST /products/:id/write-offs", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("records a Write-off by the signed-in Storekeeper at the server time, answers with it, and lowers the Stock Level", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 5);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-04T05:06:07.089Z") });

    const res = await postWriteOff(product.id, { quantity: 1.25, note: "Torn bag" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      productId: product.id,
      type: "write-off",
      quantity: 1.25,
      note: "Torn bag",
      recordedAt: "2026-03-04T05:06:07.089Z",
      recordedBy: { id: keeperId, name: "Store Keeper" },
    });
    await expectStockLevel(3.75);
  });

  it("returns 409 with the Stock Level for a Write-off larger than the Stock Level by one thousandth and records nothing", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 2.5);

    const res = await postWriteOff(product.id, { quantity: 2.501 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String), stockLevel: 2.5 });
    await expectStockLevel(2.5);
  });

  it("allows a Write-off of exactly the Stock Level, which leaves a Stock Level of 0", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 0.1);
    await addReceipt(product.id, 0.2);

    const res = await postWriteOff(product.id, { quantity: 0.3 });

    expect(res.status).toBe(201);
    await expectStockLevel(0);
  });

  it("subtracts earlier Write-offs when it checks the Stock Level", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 3);
    expect((await postWriteOff(product.id, { quantity: 2 })).status).toBe(201);

    const res = await postWriteOff(product.id, { quantity: 1.001 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String), stockLevel: 1 });
    await expectStockLevel(1);
  });

  it("returns 409 with a Stock Level of 0 for a Product with no Stock Movements and records nothing", async () => {
    const product = await addProduct(flour);

    const res = await postWriteOff(product.id, { quantity: 0.001 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String), stockLevel: 0 });
    await expectNothingRecorded();
  });

  it.each([
    ["no note", {}, null],
    ["an empty note", { note: "  " }, null],
    ["a note with surrounding spaces", { note: "  Damaged " }, "Damaged"],
    ["a note of 500 characters", { note: "x".repeat(500) }, "x".repeat(500)],
  ])("accepts %s", async (_label, override, expected) => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 1);

    const res = await postWriteOff(product.id, { quantity: 1, ...override });

    expect(res.status).toBe(201);
    expect(res.body.note).toBe(expected);
  });

  it("accepts a quantity that is inexact in floating point", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 2);

    const res = await postWriteOff(product.id, { quantity: 1.1 });

    expect(res.status).toBe(201);
    expect(res.body.quantity).toBe(1.1);
    await expectStockLevel(0.9);
  });

  const invalidWriteOffs = [
    ["no body", undefined],
    ["an array", [{ quantity: 1 }]],
    ["a missing quantity", { note: "Damaged" }],
    ["a quantity as a string", { quantity: "1" }],
    ["a null quantity", { quantity: null }],
    ["a zero quantity", { quantity: 0 }],
    ["a negative quantity", { quantity: -1 }],
    ["a quantity with four decimal places", { quantity: 1.2345 }],
    ["a quantity below one thousandth", { quantity: 0.0001 }],
    ["a quantity above the largest", { quantity: 1_000_000_000.001 }],
    ["a huge quantity", { quantity: 1e300 }],
    ["a non-string note", { quantity: 1, note: 42 }],
    ["a note of 501 characters", { quantity: 1, note: "x".repeat(501) }],
  ] as const;

  it.each(invalidWriteOffs)("returns 400 for %s and records nothing", async (_label, body) => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 5);

    const res = await postWriteOff(product.id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    await expectStockLevel(5);
  });

  it("returns 400 for a fractional quantity of a Product counted in pieces and records nothing", async () => {
    const product = await addProduct({ name: "Eggs", sku: "EG-1", unit: "pcs" });
    await addReceipt(product.id, 5);

    const res = await postWriteOff(product.id, { quantity: 0.5 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    await expectStockLevel(5);
  });

  it.each(invalidWriteOffs)("returns 400, not 404, for %s on an unknown Product", async (_label, body) => {
    await addProduct(flour);

    for (const id of ["999", "abc"]) {
      const res = await postWriteOff(id, body);

      expect(res.status).toBe(400);
    }
  });

  it("returns 404 for a fractional quantity in pieces on an unknown Product, whose Unit of measure is unknown", async () => {
    await addProduct({ name: "Eggs", sku: "EG-1", unit: "pcs" });

    const res = await postWriteOff("999", { quantity: 0.5 });

    expect(res.status).toBe(404);
  });

  it.each([
    ["an unknown id", "999"],
    ["a non-integer id", "abc"],
    ["a fractional id", "1.5"],
  ])("returns 404, not 409, for %s", async (_label, id) => {
    await addProduct(flour);

    const res = await postWriteOff(id, { quantity: 1 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

function getMovements(productId: number | string, token = keeperToken) {
  return request(app).get(`/products/${productId}/movements`).set("Authorization", `Bearer ${token}`);
}

describe("GET /products/:id/movements", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists the Product's Stock Movements newest first, each with the Employee who recorded it", async () => {
    const otherKeeper = { ...storekeeper, email: "second@shop.test", name: "Second Keeper" };
    const otherKeeperId = (await createEmployee(db, otherKeeper)).id;
    const otherKeeperToken = await getToken(otherKeeper);
    const product = await addProduct(flour);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-04T05:00:00.000Z") });
    const receipt = await postReceipt(product.id, { quantity: 5, note: "Delivery" });
    vi.setSystemTime(new Date("2026-03-04T06:00:00.000Z"));
    const writeOff = await postWriteOff(product.id, { quantity: 1.25 }, otherKeeperToken);

    const res = await getMovements(product.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: writeOff.body.id,
        productId: product.id,
        type: "write-off",
        quantity: 1.25,
        note: null,
        recordedAt: "2026-03-04T06:00:00.000Z",
        recordedBy: { id: otherKeeperId, name: "Second Keeper" },
      },
      {
        id: receipt.body.id,
        productId: product.id,
        type: "receipt",
        quantity: 5,
        note: "Delivery",
        recordedAt: "2026-03-04T05:00:00.000Z",
        recordedBy: { id: keeperId, name: "Store Keeper" },
      },
    ]);
  });

  it("orders Stock Movements recorded at the same time by id, highest first", async () => {
    const product = await addProduct(flour);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-04T05:00:00.000Z") });
    const ids = [];
    for (const quantity of [1, 2, 3]) {
      ids.push((await postReceipt(product.id, { quantity })).body.id);
    }

    const res = await getMovements(product.id);

    expect(res.status).toBe(200);
    expect(res.body.map((movement: { id: number }) => movement.id)).toEqual(ids.toReversed());
    expect(res.body.map((movement: { quantity: number }) => movement.quantity)).toEqual([3, 2, 1]);
  });

  it("orders by time before id, even when the server clock went back", async () => {
    const product = await addProduct(flour);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-04T06:00:00.000Z") });
    await addReceipt(product.id, 1);
    vi.setSystemTime(new Date("2026-03-04T05:00:00.000Z"));
    await addReceipt(product.id, 2);

    const res = await getMovements(product.id);

    expect(res.status).toBe(200);
    expect(res.body.map((movement: { recordedAt: string }) => movement.recordedAt)).toEqual([
      "2026-03-04T06:00:00.000Z",
      "2026-03-04T05:00:00.000Z",
    ]);
  });

  it("lists only the Stock Movements of the given Product", async () => {
    const product = await addProduct(flour);
    const other = await addProduct({ name: "Sugar", sku: "SU-001", unit: "kg" });
    await addReceipt(product.id, 1);
    await addReceipt(other.id, 2);

    const res = await getMovements(product.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([expect.objectContaining({ productId: product.id, quantity: 1 })]);
  });

  it("returns an empty list for a Product with no Stock Movements", async () => {
    const product = await addProduct(flour);

    const res = await getMovements(product.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it.each([
    ["an unknown id", "999"],
    ["a non-integer id", "abc"],
    ["a fractional id", "1.5"],
  ])("returns 404 for %s", async (_label, id) => {
    await addProduct(flour);

    const res = await getMovements(id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });

  it("lets an Administrator see the movement history", async () => {
    const product = await addProduct(flour);
    await addReceipt(product.id, 2);

    const res = await getMovements(product.id, adminToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([expect.objectContaining({ type: "receipt", quantity: 2 })]);
  });
});

// Reorder Levels

const eggs = { name: "Eggs", sku: "EG-1", unit: "pcs" };

describe("Reorder Level on POST /products", () => {
  it("adds a Product with a Reorder Level and shows it on GET /products and GET /products/:id", async () => {
    const res = await postProduct({ ...flour, reorderLevel: 2.5 });

    expect(res.status).toBe(201);
    expect(res.body.reorderLevel).toBe(2.5);
    expect((await getProduct(res.body.id)).body).toEqual(res.body);
    expect((await getProducts()).body).toEqual([res.body]);
  });

  it.each([
    ["zero", flour, 0],
    ["a value that is inexact in floating point", flour, 1.1],
    ["three decimal places", flour, 0.001],
    ["the largest value", flour, 1_000_000_000],
    ["a whole number in pieces", eggs, 12],
    ["null, as no Reorder Level", flour, null],
  ])("accepts %s", async (_label, product, reorderLevel) => {
    const res = await postProduct({ ...product, reorderLevel });

    expect(res.status).toBe(201);
    expect(res.body.reorderLevel).toBe(reorderLevel);
  });

  it.each([
    ["a negative value", flour, -1],
    ["the smallest negative value", flour, -0.001],
    ["more than three decimal places", flour, 1.2345],
    ["a value above 1,000,000,000", flour, 1_000_000_000.001],
    ["a fraction in pieces", eggs, 0.5],
    ["a string", flour, "5"],
    ["a boolean", flour, true],
    ["an object", flour, { value: 5 }],
  ])("returns 400 for %s and adds nothing", async (_label, product, reorderLevel) => {
    const res = await postProduct({ ...product, reorderLevel });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getProducts()).body).toEqual([]);
  });
});

describe("Reorder Level on PATCH /products/:id", () => {
  it("sets a Reorder Level alone, keeping the name", async () => {
    const created = await addProduct(flour);

    const res = await patchProduct(created.id, { reorderLevel: 3 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...created, reorderLevel: 3 });
    expect((await getProduct(created.id)).body).toEqual({ ...created, reorderLevel: 3 });
  });

  it("changes the Reorder Level and the name together", async () => {
    const created = await addProduct({ ...flour, reorderLevel: 3 });

    const res = await patchProduct(created.id, { name: " Wheat Flour ", reorderLevel: 0.75 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...created, name: "Wheat Flour", reorderLevel: 0.75 });
    expect((await getProduct(created.id)).body).toEqual(res.body);
  });

  it("keeps the Reorder Level when only the name changes", async () => {
    const created = await addProduct({ ...flour, reorderLevel: 3 });

    const res = await patchProduct(created.id, { name: "Wheat Flour" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...created, name: "Wheat Flour" });
  });

  it("removes the Reorder Level with null", async () => {
    const created = await addProduct({ ...flour, reorderLevel: 3 });

    const res = await patchProduct(created.id, { reorderLevel: null });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...created, reorderLevel: null });
    expect((await getProduct(created.id)).body).toEqual({ ...created, reorderLevel: null });
  });

  it("sets a Reorder Level of 0", async () => {
    const created = await addProduct({ ...flour, reorderLevel: 3 });

    const res = await patchProduct(created.id, { reorderLevel: 0 });

    expect(res.status).toBe(200);
    expect(res.body.reorderLevel).toBe(0);
  });

  it.each([
    ["a negative value", flour, { reorderLevel: -1 }],
    ["more than three decimal places", flour, { reorderLevel: 1.2345 }],
    ["a value above 1,000,000,000", flour, { reorderLevel: 1_000_000_001 }],
    ["a fraction in pieces", eggs, { reorderLevel: 0.5 }],
    ["a string", flour, { reorderLevel: "5" }],
    ["a valid name with an invalid Reorder Level", flour, { name: "Wheat Flour", reorderLevel: -1 }],
    ["a valid Reorder Level with an invalid name", flour, { name: " ", reorderLevel: 1 }],
    ["a valid Reorder Level with a SKU", flour, { reorderLevel: 1, sku: "FL-002" }],
  ])("returns 400 for %s and changes nothing", async (_label, product, body) => {
    const created = await addProduct({ ...product, reorderLevel: 3 });

    const res = await patchProduct(created.id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getProduct(created.id)).body).toEqual(created);
  });

  it("returns 404 for an unknown id", async () => {
    const res = await patchProduct(999, { reorderLevel: 1 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

function getStockLevelsWhere(needsReorder: string, token = keeperToken) {
  return request(app).get("/stock-levels").query({ needsReorder }).set("Authorization", `Bearer ${token}`);
}

describe("needsReorder on GET /stock-levels", () => {
  it("shows the Reorder Level of each row", async () => {
    const product = await addProduct({ ...flour, reorderLevel: 1.5 });
    await addReceipt(product.id, 2);

    const res = await getStockLevels();

    expect(res.body).toEqual([
      {
        productId: product.id,
        name: "Flour",
        sku: "FL-001",
        unit: "kg",
        stockLevel: 2,
        reorderLevel: 1.5,
        needsReorder: false,
      },
    ]);
  });

  it.each([
    ["below", 1.999, true],
    ["at", 2, true],
    ["above", 2.001, false],
  ])("for a Stock Level %s the Reorder Level, needsReorder is %s", async (_label, stockLevel, needsReorder) => {
    const product = await addProduct({ ...flour, reorderLevel: 2 });
    await addReceipt(product.id, stockLevel);

    const res = await getStockLevels();

    expect(res.body).toEqual([expect.objectContaining({ stockLevel, reorderLevel: 2, needsReorder })]);
  });

  it("compares exact sums: 0.1 + 0.2 is at a Reorder Level of 0.3", async () => {
    const product = await addProduct({ ...flour, reorderLevel: 0.3 });
    await addReceipt(product.id, 0.1);
    await addReceipt(product.id, 0.2);

    const res = await getStockLevels();

    expect(res.body).toEqual([expect.objectContaining({ stockLevel: 0.3, needsReorder: true })]);
  });

  it("is false without a Reorder Level, even at a Stock Level of 0", async () => {
    await addProduct(flour);

    const res = await getStockLevels();

    expect(res.body).toEqual([expect.objectContaining({ stockLevel: 0, reorderLevel: null, needsReorder: false })]);
  });

  it("is true at a Stock Level of 0 with a Reorder Level of 0", async () => {
    await addProduct({ ...flour, reorderLevel: 0 });

    const res = await getStockLevels();

    expect(res.body).toEqual([expect.objectContaining({ stockLevel: 0, reorderLevel: 0, needsReorder: true })]);
  });

  it("follows a Write-off, a changed Reorder Level and a removed one", async () => {
    const product = await addProduct({ ...flour, reorderLevel: 1 });
    await addReceipt(product.id, 3);
    const needsReorder = async () => (await getStockLevels()).body[0].needsReorder;

    expect(await needsReorder()).toBe(false);
    expect((await postWriteOff(product.id, { quantity: 2 })).status).toBe(201);
    expect(await needsReorder()).toBe(true);
    await patchProduct(product.id, { reorderLevel: 0.5 });
    expect(await needsReorder()).toBe(false);
    await patchProduct(product.id, { reorderLevel: 5 });
    expect(await needsReorder()).toBe(true);
    await patchProduct(product.id, { reorderLevel: null });
    expect(await needsReorder()).toBe(false);
  });

  describe("filter", () => {
    // Apples and Butter need reordering; Bread and Cheese do not.
    let low: { id: number };
    let empty: { id: number };
    let enough: { id: number };
    let unflagged: { id: number };

    beforeEach(async () => {
      low = await addProduct({ name: "Apples", sku: "AP-1", unit: "pcs", reorderLevel: 10 });
      enough = await addProduct({ name: "Bread", sku: "BR-1", unit: "pcs", reorderLevel: 2 });
      unflagged = await addProduct({ name: "Cheese", sku: "CH-1", unit: "kg" });
      empty = await addProduct({ name: "Butter", sku: "BU-1", unit: "kg", reorderLevel: 0 });
      await addReceipt(low.id, 4);
      await addReceipt(enough.id, 5);
    });

    const productIds = (body: { productId: number }[]) => body.map((row) => row.productId);

    it("needsReorder=true lists only the Products that need reordering, sorted by name", async () => {
      const res = await getStockLevelsWhere("true");

      expect(res.status).toBe(200);
      expect(res.body.every((row: { needsReorder: boolean }) => row.needsReorder)).toBe(true);
      expect(productIds(res.body)).toEqual([low.id, empty.id]);
    });

    it("needsReorder=false lists only the others, sorted by name", async () => {
      const res = await getStockLevelsWhere("false");

      expect(res.status).toBe(200);
      expect(res.body.every((row: { needsReorder: boolean }) => !row.needsReorder)).toBe(true);
      expect(productIds(res.body)).toEqual([enough.id, unflagged.id]);
    });

    it("lets an Administrator filter", async () => {
      const res = await getStockLevelsWhere("true", adminToken);

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });

    it.each(["", "TRUE", "True", "1", "0", "yes", "null", " true"])(
      'returns 400 for needsReorder="%s"',
      async (value) => {
        const res = await getStockLevelsWhere(value);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: expect.any(String) });
      },
    );

    it("returns 400 for needsReorder given twice", async () => {
      const res = await request(app)
        .get("/stock-levels?needsReorder=true&needsReorder=false")
        .set("Authorization", `Bearer ${keeperToken}`);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: expect.any(String) });
    });
  });
});
