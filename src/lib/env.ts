import { z } from "zod";

// Server-only config. Never import this from a client component: KIOSK_API_KEY must stay off the bundle.
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(32),
  KIOSK_API_KEY: z.string().min(16),
  NEXT_PUBLIC_APP_URL: z.url(),
});

export type Env = z.infer<typeof schema>;

/** Validates config; the error names every bad variable and never echoes values. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`Missing or invalid environment variable(s): ${names.join(", ")}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
