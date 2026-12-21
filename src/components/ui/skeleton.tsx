// CMP-8 loading placeholder; static (no shimmer) per the kiosk motion rule.
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`rounded bg-raised ${className}`} />;
}
