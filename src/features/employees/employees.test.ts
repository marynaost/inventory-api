import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../../app.ts";
import { openDb, type Db } from "../../shared/db/client.ts";
import { migrateDb } from "../../shared/db/migrate.ts";
import { createEmployee, EmailInUseError, InvalidEmployeeError } from "./employees.service.ts";

const jwtSecret = new TextEncoder().encode("test-secret-test-secret-test-secret");

const valid = {
  email: "owner@shop.test",
  name: "Shop Owner",
  password: "correct horse battery",
  role: "admin",
};

let db: Db;
let app: Express;

beforeEach(() => {
  db = openDb(":memory:");
  migrateDb(db);
  app = createApp({ db, jwtSecret });
});

function signIn(email: string, password: string) {
  return request(app).post("/auth/login").send({ email, password });
}

describe("createEmployee (used by the admin:create script)", () => {
  it("creates an Administrator who can sign in", async () => {
    await createEmployee(db, valid);

    const res = await signIn(valid.email, valid.password);

    expect(res.status).toBe(200);
  });

  it("returns the Employee without the password or its hash", async () => {
    const employee = await createEmployee(db, { ...valid, email: "  Owner@SHOP.test ", name: " Shop Owner " });

    expect(employee).toEqual({
      id: expect.any(Number),
      email: "owner@shop.test",
      name: "Shop Owner",
      role: "admin",
      createdAt: expect.any(Date),
    });
  });

  it("stores the email trimmed and in lower case, so it signs in as typed later", async () => {
    await createEmployee(db, { ...valid, email: "  Owner@SHOP.test " });

    const res = await signIn("owner@shop.test", valid.password);

    expect(res.status).toBe(200);
  });

  it("also creates a Storekeeper", async () => {
    const employee = await createEmployee(db, { ...valid, role: "storekeeper" });

    expect(employee.role).toBe("storekeeper");
    expect((await signIn(valid.email, valid.password)).status).toBe(200);
  });

  it("rejects an email that is already taken in another letter case", async () => {
    await createEmployee(db, valid);

    await expect(
      createEmployee(db, { ...valid, email: " OWNER@shop.TEST", name: "Someone Else" }),
    ).rejects.toThrow(EmailInUseError);
  });

  it("keeps the first Employee's password when a duplicate is rejected", async () => {
    await createEmployee(db, valid);
    await createEmployee(db, { ...valid, password: "another password" }).catch(() => {});

    expect((await signIn(valid.email, valid.password)).status).toBe(200);
    expect((await signIn(valid.email, "another password")).status).toBe(401);
  });

  it.each([
    ["an empty email", { email: "" }],
    ["an email without @", { email: "owner.shop.test" }],
    ["an email with a space inside", { email: "shop owner@shop.test" }],
    ["an empty name", { name: "" }],
    ["a name of only spaces", { name: "   " }],
    ["a password of 7 characters", { password: "1234567" }],
    ["a password of 257 characters", { password: "x".repeat(257) }],
    ["an unknown Role", { role: "manager" }],
    ["a Role in another letter case", { role: "Admin" }],
  ])("rejects %s", async (_label, override) => {
    const input = { ...valid, ...override };

    await expect(createEmployee(db, input)).rejects.toThrow(InvalidEmployeeError);

    expect((await signIn(input.email, input.password)).status).toBe(401);
  });

  it.each([
    ["8 characters", "12345678"],
    ["256 characters", "x".repeat(256)],
    ["8 characters outside the Basic Multilingual Plane", "🔑".repeat(8)],
  ])("accepts a password of %s", async (_label, password) => {
    await createEmployee(db, { ...valid, password });

    expect((await signIn(valid.email, password)).status).toBe(200);
  });

  it("counts password length in characters, not UTF-16 code units", async () => {
    // 129 emoji are 129 characters (within 8 to 256) but 258 UTF-16 code units.
    await createEmployee(db, { ...valid, password: "🔑".repeat(129) });

    expect((await signIn(valid.email, "🔑".repeat(129))).status).toBe(200);
  });
});

describe("POST /employees", () => {
  const keeper = {
    email: "keeper@shop.test",
    name: "Store Keeper",
    password: "keeper password",
    role: "storekeeper",
  };

  let adminToken: string;

  beforeEach(async () => {
    await createEmployee(db, valid);
    adminToken = await getToken(valid);
  });

  async function getToken({ email, password }: { email: string; password: string }): Promise<string> {
    const res = await signIn(email, password);
    expect(res.status).toBe(200);
    return res.body.token;
  }

  function postEmployee(token: string, body?: object) {
    return request(app).post("/employees").set("Authorization", `Bearer ${token}`).send(body);
  }

  it.each(["storekeeper", "admin"])("lets an Administrator add an Employee with Role %s who can sign in", async (role) => {
    const res = await postEmployee(adminToken, { ...keeper, role });

    expect(res.status).toBe(201);
    // toEqual also proves that neither the password nor its hash is in the body.
    expect(res.body).toEqual({
      id: expect.any(Number),
      email: "keeper@shop.test",
      name: "Store Keeper",
      role,
      createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
    });
    expect((await signIn(keeper.email, keeper.password)).status).toBe(200);
  });

  it("returns 403 for a Storekeeper, even with an invalid body, and adds nobody", async () => {
    expect((await postEmployee(adminToken, keeper)).status).toBe(201);
    const keeperToken = await getToken(keeper);
    const another = { ...keeper, email: "another@shop.test" };

    for (const body of [another, {}]) {
      const res = await postEmployee(keeperToken, body);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Forbidden" });
    }
    expect((await signIn(another.email, another.password)).status).toBe(401);
  });

  it("returns 401 without a valid token and adds nobody", async () => {
    for (const res of [
      await request(app).post("/employees").send(keeper),
      await postEmployee("not-a-token", keeper),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Unauthorized" });
    }
    expect((await signIn(keeper.email, keeper.password)).status).toBe(401);
  });

  it.each([
    ["no body", undefined],
    ["an array", [keeper]],
    ["a missing email", { ...keeper, email: undefined }],
    ["a missing name", { ...keeper, name: undefined }],
    ["a missing password", { ...keeper, password: undefined }],
    ["a missing Role", { ...keeper, role: undefined }],
    ["a non-string name", { ...keeper, name: 42 }],
    ["an empty name", { ...keeper, name: "  " }],
    ["an invalid email", { ...keeper, email: "keeper.shop.test" }],
    ["a password of 7 characters", { ...keeper, password: "1234567" }],
    ["a password of 257 characters", { ...keeper, password: "x".repeat(257) }],
    ["an unknown Role", { ...keeper, role: "manager" }],
  ])("returns 400 for %s", async (_label, body) => {
    const res = await postEmployee(adminToken, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it.each([
    ["the same form", valid.email],
    ["another letter case", "OWNER@Shop.Test"],
    ["surrounding spaces", "  owner@shop.test "],
  ])("returns 409 for an email already in use, given in %s", async (_label, email) => {
    const res = await postEmployee(adminToken, { ...keeper, email });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Email already in use" });
  });
});
