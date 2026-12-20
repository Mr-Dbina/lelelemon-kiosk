// Runs once when the server starts: fail fast on bad config.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getEnv } = await import("./lib/env");
  const { logger } = await import("./lib/logger");
  try {
    getEnv();
  } catch (error) {
    logger.error(error instanceof Error ? error.message : "Invalid environment");
    process.exit(1);
  }
}
