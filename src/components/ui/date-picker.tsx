"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { addDays, formatMdy, monthGrid, toManilaDate } from "@/lib/admin/dates";
import { inputClass } from "./field";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const monthName = new Intl.DateTimeFormat("en-PH", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
const longDate = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", dateStyle: "full" });
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

const firstOf = (date: string) => `${date.slice(0, 7)}-01`;
const shiftMonth = (month: string, n: number) => {
  const d = utc(month);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Calendar date picker in place of <input type="date">. Value stays "YYYY-MM-DD" ("" = none), the
 * format the admin APIs take; "today" is the Manila calendar day.
 */
export function DatePicker({
  label,
  value,
  onChange,
  placeholder = "MM/DD/YYYY",
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState(value || toManilaDate(new Date()));
  const [style, setStyle] = useState<CSSProperties>();
  const today = toManilaDate(new Date());
  const month = firstOf(focus);

  function show() {
    setFocus(value || today);
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function pick(date: string) {
    onChange(date);
    close();
  }

  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const r = trigger.current.getBoundingClientRect();
    const width = 304;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const up = window.innerHeight - r.bottom < 380 && r.top > 380;
    setStyle({
      left,
      width,
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !panel.current?.contains(t)) dismiss();
    };
    const onScroll = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) dismiss();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [open]);

  // Roving focus: the focused day is the only tabbable one; arrow keys move it.
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>(`[data-date="${focus}"]`)?.focus();
  }, [open, focus]);

  function onPanelKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return close();
    }
    const day = (e.target as HTMLElement).dataset.date;
    if (!day) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step) {
      e.preventDefault();
      setFocus(addDays(day, step));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      setFocus(shiftMonth(firstOf(day), e.key === "PageUp" ? -1 : 1));
    }
  }

  const nav = "inline-flex size-9 items-center justify-center rounded-full hover:bg-raised";
  const footer = "min-h-9 rounded-full px-4 text-sm font-semibold hover:bg-raised";
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      <button
        ref={trigger}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            show();
          }
        }}
        className={`${inputClass} flex items-center justify-between gap-2 text-left tabular-nums`}
      >
        <span className={value ? "" : "text-muted"}>{value ? formatMdy(value) : placeholder}</span>
        <CalendarDays aria-hidden className="size-4 shrink-0 text-text-2" strokeWidth={1.5} />
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={`Choose ${label.toLowerCase()}`}
          style={style}
          onKeyDown={onPanelKey}
          className="fixed z-50 rounded-lg border border-line bg-surface p-3 text-sm text-text shadow-lift"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              className={nav}
              onClick={() => setFocus(shiftMonth(month, -1))}
            >
              <ChevronLeft aria-hidden className="size-4" strokeWidth={1.5} />
            </button>
            <span aria-live="polite" className="font-display text-base font-semibold">
              {monthName.format(utc(month))}
            </span>
            <button
              type="button"
              aria-label="Next month"
              className={nav}
              onClick={() => setFocus(shiftMonth(month, 1))}
            >
              <ChevronRight aria-hidden className="size-4" strokeWidth={1.5} />
            </button>
          </div>
          <div role="grid" aria-label={monthName.format(utc(month))} className="grid gap-1">
            <div role="row" className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((d) => (
                <span
                  key={d}
                  role="columnheader"
                  className="flex h-8 items-center justify-center text-xs font-medium text-muted"
                >
                  {d}
                </span>
              ))}
            </div>
            {Array.from({ length: 6 }, (_, w) => (
              <div key={w} role="row" className="grid grid-cols-7 gap-1">
                {monthGrid(month)
                  .slice(w * 7, w * 7 + 7)
                  .map((date) => {
                    const selected = date === value;
                    const outside = date.slice(0, 7) !== month.slice(0, 7);
                    return (
                      <span key={date} role="gridcell" aria-selected={selected}>
                        <button
                          type="button"
                          data-date={date}
                          tabIndex={date === focus ? 0 : -1}
                          aria-label={longDate.format(utc(date))}
                          aria-current={date === today ? "date" : undefined}
                          onClick={() => pick(date)}
                          className={`flex size-9 items-center justify-center rounded-full tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text ${
                            selected
                              ? "bg-brand font-semibold text-on-brand"
                              : `hover:bg-option-hover ${outside ? "text-muted" : ""} ${
                                  date === today
                                    ? "font-semibold ring-1 ring-inset ring-field-line"
                                    : ""
                                }`
                          }`}
                        >
                          {Number(date.slice(8))}
                        </button>
                      </span>
                    );
                  })}
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-2">
            <button type="button" className={`${footer} text-text-2`} onClick={() => pick("")}>
              Clear
            </button>
            <button type="button" className={footer} onClick={() => pick(today)}>
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
