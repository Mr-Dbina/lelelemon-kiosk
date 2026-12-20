import { describe, expect, it } from "vitest";
import { assertCentavos, calculateChange, formatPhp, isCentavos, MAX_CENTAVOS } from "@/lib/money";

describe("money", () => {
  it("formats centavos as pesos", () => {
    expect(formatPhp(4900)).toBe("₱49.00");
    expect(formatPhp(0)).toBe("₱0.00");
    expect(formatPhp(123456)).toBe("₱1,234.56");
  });

  it("calculates change", () => {
    expect(calculateChange(9800, 10000)).toBe(200);
    expect(calculateChange(9800, 9800)).toBe(0);
  });

  it("rejects cash below total", () => {
    expect(() => calculateChange(9800, 9000)).toThrow(/less than total/);
  });

  it("accepts only whole centavos in range", () => {
    expect(isCentavos(0)).toBe(true);
    expect(isCentavos(MAX_CENTAVOS)).toBe(true);
    for (const bad of [-1, 49.5, MAX_CENTAVOS + 1, Number.NaN, "4900"])
      expect(isCentavos(bad)).toBe(false);
    expect(() => assertCentavos(49.5, "price")).toThrow(/price/);
    expect(() => formatPhp(-100)).toThrow(RangeError);
  });
});
