import type { ReactNode } from "react";

// CMP-9 status badge: always text, color only reinforces it.
const tones = {
  neutral: "bg-raised text-text-2",
  high: "bg-raised text-high",
  normal: "bg-raised text-normal",
  low: "bg-raised text-low",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
