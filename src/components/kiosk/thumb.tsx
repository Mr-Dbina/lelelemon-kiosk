import { CupSoda } from "lucide-react";
import type { SeriesRow } from "@/lib/sync/dexie";

const PASTELS = ["bg-pastel-1", "bg-pastel-2", "bg-pastel-3", "bg-pastel-4"];

/** Drink art: the product photo when one is set, else a pastel backdrop rotated by series. */
export function Thumb({
  seriesId,
  series,
  image,
  className = "",
}: {
  seriesId: string | undefined;
  series: SeriesRow[];
  /** Data URL from the synced catalog. */
  image?: string | null;
  className?: string;
}) {
  const i = Math.max(
    0,
    series.findIndex((s) => s.id === seriesId),
  );
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center overflow-hidden text-text-2 ${PASTELS[i % PASTELS.length]} ${className}`}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL from IndexedDB, works offline
        <img src={image} alt="" draggable={false} className="size-full object-cover" />
      ) : (
        <CupSoda className="size-1/2" strokeWidth={1.5} />
      )}
    </span>
  );
}
