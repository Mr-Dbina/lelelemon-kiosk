// All money is integer centavos (PHP). Never floats.

/** Upper bound matching the DB CHECK on every money column (CON-3). */
export const MAX_CENTAVOS = 10_000_000;

export function isCentavos(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_CENTAVOS;
}

export function assertCentavos(value: unknown, name = "amount"): number {
  if (!isCentavos(value))
    throw new RangeError(`${name} must be whole centavos between 0 and ${MAX_CENTAVOS}`);
  return value;
}

/** Change due for a cash payment; throws when cash does not cover the total (FAIL-8). */
export function calculateChange(totalCentavos: number, cashCentavos: number): number {
  assertCentavos(totalCentavos, "total");
  assertCentavos(cashCentavos, "cash");
  if (cashCentavos < totalCentavos) throw new RangeError("cash is less than total");
  return cashCentavos - totalCentavos;
}

/** Keypad entry of whole pesos -> centavos. Decimals, signs and amounts over MAX_CENTAVOS give null. */
export function pesosToCentavos(input: string): number | null {
  if (!/^\d{1,9}$/.test(input)) return null;
  const centavos = Number(input) * 100;
  return isCentavos(centavos) ? centavos : null;
}

/** Admin price entry in pesos ("65", "65.5", "65.50") -> centavos, parsed as text (no float math). Invalid -> null. */
export function parsePesos(input: string): number | null {
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const centavos = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return isCentavos(centavos) ? centavos : null;
}

const php = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

/** 4900 -> "₱49.00" */
export function formatPhp(centavos: number): string {
  return php.format(assertCentavos(centavos) / 100);
}
