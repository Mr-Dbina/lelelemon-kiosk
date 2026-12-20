import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// With a config file Prisma loads no .env itself; local secrets live in .env.local (Vercel injects env directly).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
});
