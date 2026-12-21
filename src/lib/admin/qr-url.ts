// Server only (Buffer): kept apart from qr.ts, which the settings screen imports.

/** data:<mime>;base64,... for display, or null when no QR is set. */
export function qrDataUrl(bytes: Uint8Array | null, mime: string | null): string | null {
  return bytes && mime ? `data:${mime};base64,${Buffer.from(bytes).toString("base64")}` : null;
}
