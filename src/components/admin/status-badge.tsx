import { Badge } from "@/components/ui/badge";
import type { StockStatus } from "@/lib/admin/inventory";

// CMP-9 status badge: text first, color bar only reinforces it.
const look = {
  full: { label: "Full", tone: "high", bar: "bg-bar-high" },
  low: { label: "Low", tone: "normal", bar: "bg-bar-normal" },
  out: { label: "Out", tone: "low", bar: "bg-bar-low" },
} as const;

export function StatusBadge({ status }: { status: StockStatus }) {
  const { label, tone, bar } = look[status];
  return (
    <Badge tone={tone}>
      <span aria-hidden className={`h-3 w-1 rounded-full ${bar}`} />
      {label}
    </Badge>
  );
}
