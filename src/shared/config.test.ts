import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

const validSecret = "a".repeat(32);

describe("loadConfig", () => {
  it("returns the signing secret as bytes when JWT_SECRET has at least 32 bytes", () => {
    const config = loadConfig({ JWT_SECRET: validSecret });

    expect(Buffer.from(config.jwtSecret).toString()).toBe(validSecret);
  });

  it("throws when JWT_SECRET is missing", () => {
    expect(() => loadConfig({})).toThrow(/JWT_SECRET/);
  });

  it("throws when JWT_SECRET is empty", () => {
    expect(() => loadConfig({ JWT_SECRET: "" })).toThrow(/JWT_SECRET/);
  });

  it("throws when JWT_SECRET is shorter than 32 bytes", () => {
    expect(() => loadConfig({ JWT_SECRET: "a".repeat(31) })).toThrow(/at least 32 bytes/);
  });

  it("counts bytes, not characters", () => {
    // 16 two-byte characters are 32 bytes.
    expect(() => loadConfig({ JWT_SECRET: "é".repeat(16) })).not.toThrow();
  });
});
