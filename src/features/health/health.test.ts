import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../app.ts";
import { openDb } from "../../shared/db/client.ts";

const jwtSecret = new TextEncoder().encode("test-secret-test-secret-test-secret");

describe("GET /health", () => {
  it("returns 200 and status ok when the database answers", async () => {
    const app = createApp({ db: openDb(":memory:"), jwtSecret });

    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns 503 and status error when the database is unavailable", async () => {
    const db = openDb(":memory:");
    db.$client.close();
    const app = createApp({ db, jwtSecret });

    const res = await request(app).get("/health");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "error" });
  });
});

describe("unknown route", () => {
  it("returns 404 with a JSON body", async () => {
    const app = createApp({ db: openDb(":memory:"), jwtSecret });

    const res = await request(app).get("/no-such-route");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});
