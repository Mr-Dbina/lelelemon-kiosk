// API-11 QR upload checks (SEC-10, FAIL-18): allow-listed type, 200 KB cap (DB CHECK ck_settings_qr_size),
// and magic bytes that match the declared type. SVG and anything else is refused.

export const QR_MAX_BYTES = 204_800;
export const QR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type QrType = (typeof QR_TYPES)[number];

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** Image type from the file's first bytes, or null. */
export function sniffImage(b: Uint8Array): QrType | null {
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8)) return "image/webp";
  return null;
}

export type QrCheck = { ok: true; mime: QrType } | { ok: false; message: string };

export function checkQr(declaredType: string, bytes: Uint8Array): QrCheck {
  if (!(QR_TYPES as readonly string[]).includes(declaredType))
    return { ok: false, message: "Use a PNG, JPEG or WebP image." };
  if (bytes.byteLength === 0) return { ok: false, message: "The file is empty." };
  if (bytes.byteLength > QR_MAX_BYTES)
    return { ok: false, message: "Use an image of 200 KB or less." };
  const actual = sniffImage(bytes);
  if (actual !== declaredType)
    return { ok: false, message: "The file is not a valid PNG, JPEG or WebP image." };
  return { ok: true, mime: actual };
}
