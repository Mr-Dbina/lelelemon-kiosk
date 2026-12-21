import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_MOVEMENT, movementInputSchema, stockStatus } from "@/lib/admin/inventory";
import { checkQr, QR_MAX_BYTES, sniffImage } from "@/lib/admin/qr";

describe("stockStatus (US-9)", () => {
  it("is out at or below zero, including negative stock from offline shortfalls", () => {
    expect(stockStatus(0, 10)).toBe("out");
    expect(stockStatus(-180, 10)).toBe("out");
  });
  it("is low at or below the threshold and full above it", () => {
    expect(stockStatus(10, 10)).toBe("low");
    expect(stockStatus(10.001, 10)).toBe("full");
  });
  it("never reports low for a zero threshold while stock is positive", () => {
    expect(stockStatus(0.5, 0)).toBe("full");
  });
});

describe("movementInputSchema (TEST-14, FAIL-16)", () => {
  const ingredientId = randomUUID();
  const parse = (body: object) => movementInputSchema.safeParse({ ingredientId, ...body });

  it("accepts a positive stock in and trims an empty note to null", () => {
    const r = parse({ qtyDelta: 5000, reason: "stock_in", note: "  " });
    expect(r.success && r.data).toEqual({
      ingredientId,
      qtyDelta: 5000,
      reason: "stock_in",
      note: null,
    });
  });
  it("rejects zero, negative stock in, and non-numbers", () => {
    expect(parse({ qtyDelta: 0, reason: "stock_in" }).success).toBe(false);
    expect(parse({ qtyDelta: -5, reason: "stock_in" }).success).toBe(false);
    expect(parse({ qtyDelta: 0, reason: "adjustment" }).success).toBe(false);
    expect(parse({ qtyDelta: "5", reason: "stock_in" }).success).toBe(false);
    expect(parse({ qtyDelta: Number.NaN, reason: "stock_in" }).success).toBe(false);
  });
  it("allows a whole negative adjustment within the cap and refuses fractions", () => {
    expect(parse({ qtyDelta: -12, reason: "adjustment", note: "spill" }).success).toBe(true);
    expect(parse({ qtyDelta: -12.5, reason: "adjustment" }).success).toBe(false);
    expect(parse({ qtyDelta: 0.125, reason: "stock_in" }).success).toBe(false);
    expect(parse({ qtyDelta: MAX_MOVEMENT + 1, reason: "stock_in" }).success).toBe(false);
  });
  it("rejects kiosk-only reasons, unknown ids and long notes", () => {
    expect(parse({ qtyDelta: 1, reason: "sale" }).success).toBe(false);
    expect(parse({ qtyDelta: 1, reason: "void" }).success).toBe(false);
    expect(
      movementInputSchema.safeParse({ ingredientId: "x", qtyDelta: 1, reason: "stock_in" }).success,
    ).toBe(false);
    expect(parse({ qtyDelta: 1, reason: "stock_in", note: "x".repeat(501) }).success).toBe(false);
  });
});

describe("GCash QR checks (SEC-10, FAIL-18)", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');

  it("recognises PNG, JPEG and WebP by magic bytes", () => {
    expect(sniffImage(png)).toBe("image/png");
    expect(sniffImage(jpeg)).toBe("image/jpeg");
    expect(sniffImage(webp)).toBe("image/webp");
    expect(sniffImage(svg)).toBeNull();
  });
  it("accepts a matching allow-listed image", () => {
    expect(checkQr("image/png", png)).toEqual({ ok: true, mime: "image/png" });
  });
  it("rejects SVG, text renamed to .png, type mismatches, empty and oversized files", () => {
    expect(checkQr("image/svg+xml", svg).ok).toBe(false);
    expect(checkQr("image/png", new TextEncoder().encode("hello")).ok).toBe(false);
    expect(checkQr("image/png", jpeg).ok).toBe(false);
    expect(checkQr("image/png", new Uint8Array()).ok).toBe(false);
    const big = new Uint8Array(QR_MAX_BYTES + 1);
    big.set(png);
    expect(checkQr("image/png", big)).toEqual({
      ok: false,
      message: "Use an image of 200 KB or less.",
    });
    const max = new Uint8Array(QR_MAX_BYTES);
    max.set(png);
    expect(checkQr("image/png", max).ok).toBe(true);
  });
});
