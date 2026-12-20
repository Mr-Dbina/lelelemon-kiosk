import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/lelelemon",
  AUTH_SECRET: "a".repeat(32),
  KIOSK_API_KEY: "k".repeat(16),
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
};

describe("parseEnv", () => {
  it("accepts a complete config", () => {
    expect(parseEnv(valid).KIOSK_API_KEY).toBe(valid.KIOSK_API_KEY);
  });

  it("names a missing variable", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it("names a too-short secret without echoing its value", () => {
    const run = () => parseEnv({ ...valid, KIOSK_API_KEY: "short-secret" });
    expect(run).toThrow(/KIOSK_API_KEY/);
    expect(run).not.toThrow(/short-secret/);
  });
});
