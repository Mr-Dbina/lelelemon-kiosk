"use client";

import { QR_MAX_BYTES, QR_TYPES } from "@/lib/admin/qr";

// Product photo prep in the browser. The server re-checks type, magic bytes and the 200 KB cap.

/** Longest side after resizing: kiosk cards show photos at ~96 px, so 384 covers 4x screens. */
export const IMAGE_MAX_SIDE = 384;
/** Largest original we try to resize (a phone photo); the stored file is far smaller. */
export const IMAGE_MAX_PICK_BYTES = 15 * 1024 * 1024;

/** Message for a file that can't be used, or null. SVG and other types are refused. */
export function pickError(file: { type: string; size: number }): string | null {
  if (!(QR_TYPES as readonly string[]).includes(file.type)) return "Use a PNG, JPEG or WebP image.";
  if (file.size > IMAGE_MAX_PICK_BYTES) return "Use an image of 15 MB or less.";
  return null;
}

/** Downscales to IMAGE_MAX_SIDE and re-encodes as WebP (JPEG where WebP encoding is missing). */
export async function shrinkImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string) =>
    new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  let blob = await encode("image/webp");
  if (blob?.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) throw new Error("This image could not be read.");
  if (blob.size > QR_MAX_BYTES) throw new Error("This image is too detailed. Try another photo.");
  return new File([blob], blob.type === "image/webp" ? "product.webp" : "product.jpg", {
    type: blob.type,
  });
}

/** data: URL for a preview (the CSP allows data: images, not blob:). */
export const toDataUrl = (file: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });
