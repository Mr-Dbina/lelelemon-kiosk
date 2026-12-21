import type { HTMLAttributes } from "react";

// CMP-4: surface, 1 px border, radius 8 px.
export function Card({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded border border-line bg-surface p-4 ${className}`} {...props} />;
}
