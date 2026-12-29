import { beforeEach, describe, expect, it } from "vitest";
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
let keeperToken: string;
let adminToken: string;

beforeEach(async () => {
  db = openDb(":memory:");
  migrateDb(db);
  app = createApp({ db, jwtSecret });
  await createEmployee(db, storekeeper);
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
    for (const body of [flour, {}]) {
      const res = await postProduct(body, adminToken);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Forbidden" });
    }
    expect((await getProducts()).body).toEqual([]);
  });

  it("returns 403 to an Administrator who renames a Product, even with an invalid body, and changes nothing", async () => {
    const created = await addProduct(flour);

    for (const body of [{ name: "Wheat Flour" }, {}]) {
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
