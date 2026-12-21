import { describe, expect, it } from "vitest";
import {
  assertCentavos,
  calculateChange,
  formatPhp,
  isCentavos,
  MAX_CENTAVOS,
  parsePesos,
  pesosToCentavos,
} from "@/lib/money";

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

  it("parses keypad pesos to centavos, rejecting decimals and overflow", () => {
    expect(pesosToCentavos("100")).toBe(10000);
    expect(pesosToCentavos("0")).toBe(0);
    expect(pesosToCentavos("100000")).toBe(MAX_CENTAVOS);
    for (const bad of ["", "49.5", "-1", "1e3", "100001", " 1"])
      expect(pesosToCentavos(bad)).toBeNull();
  });

  it("accepts only whole centavos in range", () => {
    expect(isCentavos(0)).toBe(true);
    expect(isCentavos(MAX_CENTAVOS)).toBe(true);
    for (const bad of [-1, 49.5, MAX_CENTAVOS + 1, Number.NaN, "4900"])
      expect(isCentavos(bad)).toBe(false);
    expect(() => assertCentavos(49.5, "price")).toThrow(/price/);
    expect(() => formatPhp(-100)).toThrow(RangeError);
  });

  it("parses admin peso entries to centavos without float error", () => {
    expect(parsePesos("65")).toBe(6500);
    expect(parsePesos("65.5")).toBe(6550);
    expect(parsePesos(" 0.29 ")).toBe(29);
    expect(parsePesos("1.10")).toBe(110);
    expect(parsePesos("100000")).toBe(MAX_CENTAVOS);
    for (const bad of ["", "-5", "1.234", "1e3", "abc", "1,000", "100000.01", ".5", "5."])
      expect(parsePesos(bad)).toBeNull();
  });
});
