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

// SEC-6 / Phase 7. Static header (no nonce): a nonce would make every page dynamic and break the
// precached /kiosk shell, so Next.js's inline RSC scripts need 'unsafe-inline'. Styles need it for
// React style props (Recharts). img-src data: is for the GCash QR. Dev adds 'unsafe-eval' for React.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
