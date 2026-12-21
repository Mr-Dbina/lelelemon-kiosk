// Staff wording for API-1 rejection codes (src/lib/sync/server.ts). The server message is shown too.
const REASONS: Record<string, string> = {
  UNKNOWN_REFERENCE: "A drink, add-on or ingredient no longer exists on the server.",
  TOTAL_MISMATCH: "The order total did not match its item prices.",
  INVALID_CASH: "Cash received or change did not add up.",
  VALIDATION_ERROR: "The order data was incomplete.",
  INVALID_ORDER: "The server could not store this order.",
};

export const rejectionReason = (code: string) => REASONS[code] ?? "The server refused this order.";
