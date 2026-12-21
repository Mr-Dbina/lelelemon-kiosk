// Numbers-only text entry for admin forms. Pure, so client inputs and tests share it.

/**
 * Keeps only what a number field may hold: digits, at most `decimals` places after one ".", and a
 * leading "-" when `negative` is allowed. Letters, spaces, "e", "+" and extra signs are dropped,
 * so typing and pasting give the same result.
 */
export function sanitizeNumber(text: string, { decimals = 0, negative = false } = {}): string {
  const sign = negative && text.trimStart().startsWith("-") ? "-" : "";
  const [whole = "", ...rest] = text.replace(/[^\d.]/g, "").split(".");
  if (decimals === 0 || rest.length === 0) return sign + whole;
  return `${sign}${whole}.${rest.join("").slice(0, decimals)}`;
}

/** Whole-number text ("12", "-3") -> number; anything else (empty, "-", "1.5") -> null. */
export function parseWhole(text: string): number | null {
  return /^-?\d{1,9}$/.test(text.trim()) ? Number(text) : null;
}

/** Decimal text with up to `decimals` places ("0.125", "30") -> number; invalid -> null. */
export function parseDecimal(text: string, decimals = 3): number | null {
  const re = new RegExp(`^\\d{1,9}(?:\\.\\d{1,${decimals}})?$`);
  return re.test(text.trim()) ? Number(text) : null;
}
