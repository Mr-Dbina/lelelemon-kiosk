import { describe, expect, it } from "vitest";
import {
  assertCentavos,
  calculateChange,
  cashEntryToCentavos,
  centavosToEntry,
  computeChangeCentavos,
  formatPhp,
  isCentavos,
  MAX_CENTAVOS,
  parsePesos,
  typeCashKey,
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

  it("computes signed live change in integer centavos", () => {
    expect(computeChangeCentavos(2375, 3000)).toBe(625);
    expect(formatPhp(computeChangeCentavos(2375, 3000))).toBe("₱6.25");
    expect(computeChangeCentavos(2375, 2375)).toBe(0);
    expect(computeChangeCentavos(2375, 2000)).toBe(-375);
    // 0.1 + 0.2 style float error cannot appear: 10 + 20 centavos.
    expect(computeChangeCentavos(10, 30)).toBe(20);
    expect(() => computeChangeCentavos(23.75, 3000)).toThrow(RangeError);
  });

  it("parses keypad cash entries with up to 2 decimals", () => {
    expect(cashEntryToCentavos("30")).toBe(3000);
    expect(cashEntryToCentavos("23.75")).toBe(2375);
    expect(cashEntryToCentavos("30.50")).toBe(3050);
    expect(cashEntryToCentavos("30.5")).toBe(3050);
    expect(cashEntryToCentavos("5.")).toBe(500);
    expect(cashEntryToCentavos("")).toBe(0);
    expect(cashEntryToCentavos(".")).toBe(0);
    expect(cashEntryToCentavos("0")).toBe(0);
    expect(cashEntryToCentavos("100000")).toBe(MAX_CENTAVOS);
    expect(cashEntryToCentavos("100000.00")).toBe(MAX_CENTAVOS);
    for (const bad of ["12.345", "12..3", "1.2.3", "100000.01", "100001", "-1", "1e3", " 1", "abc"])
      expect(cashEntryToCentavos(bad)).toBeNull();
  });

  it("types keypad keys like a register", () => {
    const type = (keys: string, from = "") => [...keys].reduce(typeCashKey, from);
    expect(type("23.75")).toBe("23.75");
    expect(type("30")).toBe("30");
    expect(type("..5")).toBe("0.5"); // second "." ignored
    expect(type("1.2.3")).toBe("1.23");
    expect(type("12.345")).toBe("12.34"); // 3rd decimal ignored
    expect(type("007")).toBe("7");
    expect(type("1000000")).toBe("100000"); // cap ₱100,000.00
    expect(type(".01", "100000")).toBe("100000.0");
    expect("23.75".slice(0, -1)).toBe("23.7"); // backspace is a plain slice
  });

  it("formats centavos as a keypad entry", () => {
    expect(centavosToEntry(2375)).toBe("23.75");
    expect(centavosToEntry(5)).toBe("0.05");
    expect(cashEntryToCentavos(centavosToEntry(4900))).toBe(4900);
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
