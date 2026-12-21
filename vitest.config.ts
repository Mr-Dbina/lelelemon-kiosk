import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    // Integration files share one Neon database and assert baseline counts: run files one at a time.
    fileParallelism: false,
    // TRD 4.5: 90% on money and stock. Opt-in with --coverage (npm run test:coverage).
    coverage: {
      provider: "v8",
      include: ["src/lib/money.ts", "src/lib/stock.ts"],
      reporter: [["text", { skipFull: false }]],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90, perFile: true },
    },
  },
});
