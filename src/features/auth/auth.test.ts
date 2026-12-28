import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { sql } from "drizzle-orm";
import { decodeJwt, decodeProtectedHeader, jwtVerify, SignJWT } from "jose";
import type { Express } from "express";
import { createApp } from "../../app.ts";
import { openDb, type Db } from "../../shared/db/client.ts";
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

let db: Db;
let app: Express;

beforeEach(async () => {
  db = openDb(":memory:");
  migrateDb(db);
  await createEmployee(db, admin);
  app = createApp({ db, jwtSecret });
});

afterEach(() => {
  vi.useRealTimers();
});

// Moves only `Date`; timers stay real, so supertest keeps working.
function moveClockTo(time: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: time });
}

async function signIn(employee: { email: string; password: string } = admin): Promise<string> {
  const res = await request(app)
    .post("/auth/login")
    .send({ email: employee.email, password: employee.password });
  expect(res.status).toBe(200);
  return res.body.token;
}

function getUnknownPath(token: string) {
  return request(app).get("/no-such-route").set("Authorization", `Bearer ${token}`);
}

function logout(token: string) {
  return request(app).post("/auth/logout").set("Authorization", `Bearer ${token}`);
}

async function expectUnauthorized(pending: request.Test) {
  const res = await pending;
  expect(res.status).toBe(401);
  expect(res.body).toEqual({ error: "Unauthorized" });
}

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

describe("authentication by default", () => {
  it("returns 404 for an unknown path with a valid token", async () => {
    const res = await getUnknownPath(await signIn());

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });

  it("returns 401 for an unknown path without a token", async () => {
    await expectUnauthorized(request(app).get("/no-such-route"));
  });

  it("returns 401, not 400, for a malformed body without a token", async () => {
    await expectUnauthorized(
      request(app)
        .post("/no-such-route")
        .set("Content-Type", "application/json")
        .send('{"email": '),
    );
  });

  it("lets GET /health through without a token", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
  });
});

describe("a token that is not valid", () => {
  it.each([
    ["an empty header", () => ""],
    ["the token without a scheme", (token: string) => token],
    ["another scheme", (token: string) => `Basic ${token}`],
    ["a scheme without a token", () => "Bearer"],
    ["a malformed token", () => "Bearer not-a-token"],
    ["a token with a damaged signature", (token: string) => `Bearer ${token.slice(0, -10)}`],
  ])("is refused for %s", async (_label, header) => {
    const token = await signIn();

    await expectUnauthorized(
      request(app).get("/no-such-route").set("Authorization", header(token)),
    );
  });

  it("is refused when signed with another secret, even for an existing session", async () => {
    const otherSecret = new TextEncoder().encode("other-secret-other-secret-other-secret");
    const forged = await new SignJWT(decodeJwt(await signIn()))
      .setProtectedHeader({ alg: "HS256" })
      .sign(otherSecret);

    await expectUnauthorized(getUnknownPath(forged));
  });

  it("works until 7 days have passed and is refused after that", async () => {
    const token = await signIn();
    const expiresAt = decodeJwt(token).exp! * 1000;

    moveClockTo(expiresAt - 1000);
    expect((await getUnknownPath(token)).status).toBe(404);

    moveClockTo(expiresAt);
    await expectUnauthorized(getUnknownPath(token));
  });

  it("is refused when its session has expired, even if the token itself has not", async () => {
    const payload = decodeJwt(await signIn());
    const expiresAt = payload.exp! * 1000;
    const longLived = await new SignJWT({ ...payload, exp: payload.exp! + 60 })
      .setProtectedHeader({ alg: "HS256" })
      .sign(jwtSecret);
    expect((await getUnknownPath(longLived)).status).toBe(404);

    moveClockTo(expiresAt);

    await expectUnauthorized(getUnknownPath(longLived));
  });

  it("is refused when its Employee was removed from the database", async () => {
    const token = await signIn();
    db.run(sql`delete from employees where email = ${admin.email}`);

    await expectUnauthorized(getUnknownPath(token));
  });
});

describe("session cleanup on sign-in", () => {
  it("deletes expired sessions of every Employee, so their tokens stay refused even if the clock goes back", async () => {
    const storekeeper = { ...admin, email: "keeper@shop.test", role: "storekeeper" };
    await createEmployee(db, storekeeper);
    const start = Date.now();
    // Session times are whole seconds: stop the clock, so both sign-ins below happen at `start`.
    moveClockTo(start);
    const old = await signIn();
    const oldOfStorekeeper = await signIn(storekeeper);

    moveClockTo(start + SEVEN_DAYS_SECONDS * 1000);
    const fresh = await signIn();
    await expectUnauthorized(getUnknownPath(old));
    expect((await getUnknownPath(fresh)).status).toBe(404);

    moveClockTo(start);
    await expectUnauthorized(getUnknownPath(old));
    await expectUnauthorized(getUnknownPath(oldOfStorekeeper));
  });

  it("keeps tokens of signed-out sessions refused and other sessions signed in", async () => {
    const signedOut = await signIn();
    const active = await signIn();
    await logout(signedOut);

    await signIn();

    await expectUnauthorized(getUnknownPath(signedOut));
    expect((await getUnknownPath(active)).status).toBe(404);
  });
});

describe("POST /auth/logout", () => {
  it("returns 204, after which the same token is refused", async () => {
    const token = await signIn();

    const res = await logout(token);

    expect(res.status).toBe(204);
    expect((await getUnknownPath(token)).status).toBe(401);
    await expectUnauthorized(logout(token));
  });

  it("signs out even when the request has a malformed body", async () => {
    const token = await signIn();

    const res = await logout(token).set("Content-Type", "application/json").send('{"a": ');

    expect(res.status).toBe(204);
    await expectUnauthorized(getUnknownPath(token));
  });

  it("leaves another session of the same Employee signed in", async () => {
    const phone = await signIn();
    const computer = await signIn();

    await logout(phone);

    expect((await getUnknownPath(phone)).status).toBe(401);
    expect((await getUnknownPath(computer)).status).toBe(404);
  });

  it("returns 401 without a token", async () => {
    await expectUnauthorized(request(app).post("/auth/logout"));
  });
});
