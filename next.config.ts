import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

// Setting additionalPrecacheEntries turns off Serwist's own public/ scan, so list public/ here.
const publicEntries = readdirSync("public", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !/^(sw\.js(\.map)?|swe-worker-.*\.js)$/.test(f.name))
  .map((f) => {
    const file = join(f.parentPath, f.name);
    return {
      url: "/" + file.slice("public".length + 1).replaceAll("\\", "/"),
      revision: createHash("md5").update(readFileSync(file)).digest("hex"),
    };
  });

const withSerwist = withSerwistInit({
  swSrc: "src/sw.ts",
  swDest: "public/sw.js",
  // Registered by SwUpdatePrompt so it can show the reload prompt.
  register: false,
  // Never reload on reconnect: it would wipe a cart mid-order.
  reloadOnOnline: false,
  disable: process.env.NODE_ENV === "development",
  // Kiosk shell must open offline on first launch after install.
  additionalPrecacheEntries: [
    ...publicEntries,
    ...["/kiosk", "/manifest.webmanifest"].map((url) => ({ url, revision: randomUUID() })),
  ],
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default withSerwist(nextConfig);
