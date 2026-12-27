import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { decodeJwt, decodeProtectedHeader, jwtVerify } from "jose";
import type { Express } from "express";
import { createApp } from "../../app.ts";
import { openDb } from "../../shared/db/client.ts";
import { migrateDb } from "../../shared/db/migrate.ts";
import { createEmployee } from "../employees/employees.service.ts";

const jwtSecret = new TextEncoder().encode("test-secret-test-secret-test-secret");
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;

const admin = {
  email: "owner@shop.test",
  name: "Shop Owner",
  password: "correct horse battery",
  role: "admin",
} as const;

let app: Express;

beforeEach(async () => {
  const db = openDb(":memory:");
  migrateDb(db);
  await createEmployee(db, admin);
  app = createApp({ db, jwtSecret });
});

describe("POST /auth/login", () => {
  it("returns a token and its expiry for valid credentials", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: admin.email, password: admin.password });

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(["expiresAt", "token"]);
    expect(typeof res.body.token).toBe("string");
  });

  it("issues an HS256 token with sub, jti, iat and exp that lives exactly 7 days", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: admin.email, password: admin.password });

    const { payload } = await jwtVerify(res.body.token, jwtSecret);
    expect(decodeProtectedHeader(res.body.token).alg).toBe("HS256");
    expect(Object.keys(payload).sort()).toEqual(["exp", "iat", "jti", "sub"]);
    expect(payload.sub).toMatch(/^\d+$/);
    expect(payload.jti).toMatch(/^[0-9a-f-]{36}$/);
    const { exp, iat } = payload;
    if (exp === undefined || iat === undefined) {
      throw new Error("token has no exp or iat");
    }
    expect(exp - iat).toBe(SEVEN_DAYS_SECONDS);
    expect(new Date(res.body.expiresAt).getTime()).toBe(exp * 1000);
    expect(res.body.expiresAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it("issues a different session id on every sign-in", async () => {
    const credentials = { email: admin.email, password: admin.password };

    const first = await request(app).post("/auth/login").send(credentials);
    const second = await request(app).post("/auth/login").send(credentials);

    expect(decodeJwt(first.body.token).jti).not.toBe(decodeJwt(second.body.token).jti);
  });

  it("matches the email regardless of letter case and surrounding spaces", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: "  OWNER@Shop.Test \t", password: admin.password });

    expect(res.status).toBe(200);
  });

  it("does not trim or change the case of the password", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: admin.email, password: ` ${admin.password.toUpperCase()} ` });

    expect(res.status).toBe(401);
  });

  it("returns the same 401 body for an unknown email and for a wrong password", async () => {
    const unknownEmail = await request(app)
      .post("/auth/login")
      .send({ email: "nobody@shop.test", password: admin.password });
    const wrongPassword = await request(app)
      .post("/auth/login")
      .send({ email: admin.email, password: "wrong password" });

    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.body).toEqual({ error: "Invalid email or password" });
    expect(wrongPassword.body).toEqual({ error: "Invalid email or password" });
  });

  it.each([
    ["no body", undefined],
    ["an empty object", {}],
    ["a missing password", { email: admin.email }],
    ["a missing email", { password: admin.password }],
    ["a non-string email", { email: 42, password: admin.password }],
    ["a non-string password", { email: admin.email, password: ["x"] }],
    ["an array", [admin.email, admin.password]],
  ])("returns 400 for %s", async (_label, body) => {
    const res = await request(app).post("/auth/login").send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("returns 400 for a body that is not valid JSON", async () => {
    const res = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email": ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });
});
