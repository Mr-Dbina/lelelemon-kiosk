"use client";

import { useEffect, type ReactNode } from "react";

// CMP-7. Banner: inline alert. Toast: bottom-right, auto-dismisses after 4 s.
const tones = {
  neutral: "border-line bg-raised text-text",
  error: "border-low bg-surface text-low",
};

export function Banner({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded border px-4 py-3 text-base ${tones[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [message, onDone]);

  return (
    <div role="status" aria-live="polite" className="fixed bottom-24 right-4 z-50">
      {message && (
        <div className="rounded border border-line bg-surface px-4 py-3 text-base text-text shadow-lg">
          {message}
        </div>
      )}
    </div>
  );
}
