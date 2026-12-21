import { CupSoda } from "lucide-react";
import type { SeriesRow } from "@/lib/sync/dexie";

const PASTELS = ["bg-pastel-1", "bg-pastel-2", "bg-pastel-3", "bg-pastel-4"];

/** Placeholder drink art: a pastel backdrop rotated by series, until real cut-out photos exist. */
export function Thumb({
  seriesId,
  series,
  className = "",
}: {
  seriesId: string | undefined;
  series: SeriesRow[];
  className?: string;
}) {
  const i = Math.max(
    0,
    series.findIndex((s) => s.id === seriesId),
  );
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center text-text-2 ${PASTELS[i % PASTELS.length]} ${className}`}
    >
      <CupSoda className="size-1/2" strokeWidth={1.5} />
    </span>
  );
}
