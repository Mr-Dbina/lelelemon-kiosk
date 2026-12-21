// TEST-16 / FAIL-4 build check: the KIOSK_API_KEY value must not appear in anything served to browsers.
// Run after `next build`. Prints file paths only, never the key.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), false, { info: () => {}, error: console.error });

const key = process.env.KIOSK_API_KEY;
if (!key || key.length < 16) {
  console.error("KIOSK_API_KEY is not set (or under 16 chars); cannot run the bundle check.");
  process.exit(1);
}

// Client JS/CSS, prerendered HTML/RSC, and the generated service worker.
const roots = [".next/static", ".next/server/app", "public"];
const served = /\.(js|mjs|css|html|rsc|json|map|txt|body)$/;
const needle = Buffer.from(key);
const leaks = [];
let scanned = 0;

for (const root of roots) {
  if (!existsSync(root)) continue;
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !served.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    // Server-only route handler code under .next/server is not sent to clients; only scan its static output.
    if (root === ".next/server/app" && /\.(js|mjs|map)$/.test(entry.name)) continue;
    scanned++;
    if (readFileSync(file).includes(needle)) leaks.push(file);
  }
}

if (!existsSync(".next/static")) {
  console.error("No .next/static found. Run `npm run build` first.");
  process.exit(1);
}
if (leaks.length > 0) {
  console.error(`KIOSK_API_KEY value found in ${leaks.length} client file(s):`);
  for (const file of leaks) console.error(`  ${file}`);
  process.exit(1);
}
console.log(`OK: KIOSK_API_KEY value not found in ${scanned} client files.`);
