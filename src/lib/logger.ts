type Level = "info" | "warn" | "error";

export type LogFields = {
  route?: string;
  requestId?: string;
  ms?: number;
  [key: string]: unknown;
};

// JSON lines. Never pass passwords, keys, or QR bytes in fields.
function write(level: Level, msg: string, fields: LogFields = {}): void {
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (msg: string, fields?: LogFields) => write("info", msg, fields),
  warn: (msg: string, fields?: LogFields) => write("warn", msg, fields),
  error: (msg: string, fields?: LogFields) => write("error", msg, fields),
};
