"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

// CMP-6 on native <dialog>: showModal() gives focus trap, Escape, inert page and focus restore.
export function Sheet({
  open,
  onClose,
  title,
  children,
  placement = "bottom",
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  placement?: "bottom" | "center";
  /** false for destructive confirms: no overlay-click close. */
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const position =
    placement === "bottom"
      ? "mb-0 mt-auto w-full max-w-none rounded-b-none"
      : "m-auto w-[min(92vw,480px)]";

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (dismissible && e.target === e.currentTarget) onClose();
      }}
      className={`rounded-lg bg-surface p-0 text-text shadow-xl backdrop:bg-black/40 ${position}`}
    >
      {open && (
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="font-display text-[22px] font-semibold leading-snug">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex min-h-kiosk min-w-kiosk items-center justify-center rounded hover:bg-raised"
            >
              <X aria-hidden className="size-5" strokeWidth={1.5} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
