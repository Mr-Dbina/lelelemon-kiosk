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

/** Signed change for the live cash readout: negative means short. Integer centavos only. */
export function computeChangeCentavos(totalCentavos: number, receivedCentavos: number): number {
  return assertCentavos(receivedCentavos, "cash") - assertCentavos(totalCentavos, "total");
}

/**
 * Keypad cash entry ("30", "23.75", "5.", ".", "") -> centavos, parsed as text (no float math).
 * Empty and "." are 0. More than 2 decimals, a second ".", or over MAX_CENTAVOS give null.
 */
export function cashEntryToCentavos(entry: string): number | null {
  const m = /^(\d{0,9})(?:\.(\d{0,2}))?$/.exec(entry);
  if (!m) return null;
  const centavos = Number(m[1] || "0") * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return isCentavos(centavos) ? centavos : null;
}

/** Appends one keypad key ("0"-"9" or ".") to a cash entry; a key that would make it invalid is ignored. */
export function typeCashKey(entry: string, key: string): string {
  const next = (entry === "" && key === "." ? "0." : entry + key).replace(/^0+(?=\d)/, "");
  return cashEntryToCentavos(next) === null ? entry : next;
}

/** 2375 -> "23.75", for filling the keypad entry from a known amount (Exact). */
export function centavosToEntry(centavos: number): string {
  assertCentavos(centavos);
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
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
