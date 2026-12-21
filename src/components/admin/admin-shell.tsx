"use client";

import {
  CupSoda,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  Receipt,
  Settings,
  Sun,
  Tag,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LogoutButton } from "./logout-button";

// CMP-3 / Part B Section 8: 240 px sidebar from 1024 px, 64 px icon rail from 640 px (expands as an
// overlay), drawer below 640 px. Theme toggle and Sign out in the footer.
const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/inventory", label: "Inventory", icon: Package },
  { href: "/admin/products", label: "Products", icon: CupSoda },
  { href: "/admin/prices", label: "Prices", icon: Tag },
  { href: "/admin/orders", label: "Orders", icon: Receipt },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

const itemClass =
  "flex min-h-11 w-full items-center gap-3 rounded px-3 text-sm font-medium transition-colors duration-150 ease-out";

export function AdminShell({ forced, children }: { forced: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const drawer = useRef<HTMLElement>(null);

  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  // Open drawer is modal: focus moves in, Tab/Shift+Tab wrap inside it, Escape closes, and focus
  // returns to whatever opened it.
  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(
        drawer.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [],
      );
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setOpen(false);
      if (e.key !== "Tab") return;
      const list = focusables();
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      const inside = drawer.current?.contains(active) ?? false;
      if (e.shiftKey && (active === first || !inside)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (trigger?.isConnected) trigger.focus();
    };
  }, [open]);

  function toggleTheme() {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
    setDark(next);
  }

  // Labels hide on the tablet rail but stay for screen readers.
  const label = open ? "" : "sm:sr-only lg:not-sr-only";
  const ThemeIcon = dark ? Sun : Moon;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface px-2 sm:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          className="inline-flex size-11 items-center justify-center rounded hover:bg-raised"
        >
          <Menu aria-hidden className="size-5" strokeWidth={1.5} />
        </button>
        <span className="font-display text-xl font-semibold text-wordmark">Lelelemon</span>
      </header>

      {open && (
        <div
          aria-hidden
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        ref={drawer}
        aria-label="Admin"
        className={`fixed inset-y-0 left-0 z-40 flex-col border-r border-line bg-surface p-3 ${
          open ? "flex w-[80%] max-w-xs sm:w-60" : "hidden sm:flex sm:w-16 lg:w-60"
        }`}
      >
        <div className="mb-4 flex min-h-11 items-center justify-between gap-2">
          <span
            className={`px-2 font-display text-2xl font-semibold text-wordmark ${open ? "" : "sm:hidden lg:inline"}`}
          >
            Lelelemon
          </span>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded hover:bg-raised lg:hidden"
          >
            {open ? (
              <X aria-hidden className="size-5" strokeWidth={1.5} />
            ) : (
              <Menu aria-hidden className="size-5" strokeWidth={1.5} />
            )}
          </button>
        </div>

        <nav className="flex flex-col gap-1">
          {!forced &&
            NAV.map(({ href, label: text, icon: Icon }) => {
              const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  title={text}
                  className={`${itemClass} ${active ? "bg-brand text-on-brand" : "text-text hover:bg-raised"}`}
                >
                  <Icon aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
                  <span className={label}>{text}</span>
                </Link>
              );
            })}
        </nav>

        <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
          <button
            type="button"
            onClick={toggleTheme}
            aria-pressed={dark}
            title={dark ? "Light theme" : "Dark theme"}
            className={`${itemClass} text-text hover:bg-raised`}
          >
            <ThemeIcon aria-hidden className="size-5 shrink-0" strokeWidth={1.5} />
            <span className={label}>{dark ? "Light theme" : "Dark theme"}</span>
          </button>
          <LogoutButton className={`${itemClass} text-text hover:bg-raised`} labelClass={label} />
        </div>
      </aside>

      <main className="sm:pl-16 lg:pl-60">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6 p-4 sm:p-6 lg:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
