"use client";

import { Check, ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { inputClass } from "./field";

export type SelectOption = { value: string; label: string };

/**
 * Select-only combobox (WAI-ARIA APG) in place of native <select>. The panel is position: fixed
 * from the trigger's rect, so table and dialog overflow never clip it; no portal, so it stays
 * inside an open modal <dialog>'s top layer.
 */
export function Select({
  label,
  value,
  options,
  onChange,
  placeholder = "Select…",
  error,
  hideLabel = false,
  className = "",
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  /** Keep the label for screen readers only (e.g. inside a table row). */
  hideLabel?: boolean;
  className?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [style, setStyle] = useState<CSSProperties>();
  const selected = options.findIndex((o) => o.value === value);

  function show() {
    setActive(Math.max(0, selected));
    setOpen(true);
  }
  function choose(i: number) {
    const option = options[i];
    if (option) onChange(option.value);
    setOpen(false);
    trigger.current?.focus();
  }

  // Place below the trigger, or above when there is less room below.
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const r = trigger.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const up = below < 220 && r.top > below;
    setStyle({
      left: r.left,
      width: r.width,
      maxHeight: Math.min(288, up ? r.top - 12 : below),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !list.current?.contains(t)) close();
    };
    // A page or dialog scroll would detach the fixed panel from its trigger; its own scroll is fine.
    const onScroll = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(e: KeyboardEvent) {
    const last = options.length - 1;
    const move = (i: number) => {
      e.preventDefault();
      if (open) setActive(Math.max(0, Math.min(last, i)));
      else show();
    };
    switch (e.key) {
      case "ArrowDown":
        return move(active + 1);
      case "ArrowUp":
        return move(active - 1);
      case "Home":
        return open && move(0);
      case "End":
        return open && move(last);
      case "Enter":
      case " ":
        e.preventDefault();
        return open ? choose(active) : show();
      case "Escape":
        // Close only the panel, not a surrounding dialog.
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        return;
      case "Tab":
        return setOpen(false);
    }
  }

  const note = error ? `${id}-error` : undefined;
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-sm font-medium text-text"}>
        {label}
      </label>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={note}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={`${inputClass} flex items-center justify-between gap-2 text-left`}
      >
        <span className={`truncate ${selected < 0 ? "text-muted" : ""}`}>
          {options[selected]?.label ?? placeholder}
        </span>
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 text-text-2 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          strokeWidth={1.5}
        />
      </button>
      {error && (
        <p id={note} className="text-xs text-low">
          {error}
        </p>
      )}
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-labelledby={id}
          tabIndex={-1}
          style={style}
          className="fixed z-50 overflow-auto rounded-lg border border-line bg-surface p-1 text-sm text-text shadow-lift"
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === selected}
              onPointerEnter={() => setActive(i)}
              // Keep focus on the trigger so keyboard state stays in one place.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
              className={`flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded px-3 ${
                i === selected ? "bg-option-hover font-semibold" : i === active ? "bg-raised" : ""
              }`}
            >
              <span className="truncate">{o.label}</span>
              {i === selected && <Check aria-hidden className="size-4 shrink-0" strokeWidth={2} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
