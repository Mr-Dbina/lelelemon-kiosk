"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";

// Inputs and button styled after Lelelemon-Inventory-System's login.
const input =
  "h-[46px] w-full rounded-xl border border-transparent bg-[#F1F3F5] px-4 text-[14px] text-[#1e242b] placeholder-[#9aa2ae] transition focus:border-[#8CC63F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8CC63F]/20 aria-[invalid=true]:border-red-400";

export function LoginForm({ next }: { next: string }) {
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
      });
      const body = await res.json();
      if (body.success) {
        // Full navigation so middleware sees the new cookie. The server decides the forced redirect.
        window.location.assign(body.data.mustChangePassword ? "/admin/settings?force=1" : next);
        return;
      }
      setLocked(res.status === 429);
      setError(body.error?.message ?? "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="username" className="sr-only">
          Username
        </label>
        <input
          id="username"
          name="username"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Username"
          aria-invalid={error ? true : undefined}
          onChange={() => setError(null)}
          className={input}
        />
      </div>
      <div className="relative">
        <label htmlFor="password" className="sr-only">
          Password
        </label>
        <input
          id="password"
          name="password"
          type={showPassword ? "text" : "password"}
          required
          autoComplete="current-password"
          placeholder="Password"
          aria-invalid={error ? true : undefined}
          onChange={() => setError(null)}
          className={`${input} pr-12`}
        />
        <button
          type="button"
          onClick={() => setShowPassword((s) => !s)}
          aria-label={showPassword ? "Hide password" : "Show password"}
          aria-controls="password"
          aria-pressed={showPassword}
          className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#8b939f] transition-colors hover:text-[#1e242b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8CC63F]"
        >
          {showPassword ? (
            <EyeOff aria-hidden className="size-[18px]" strokeWidth={1.5} />
          ) : (
            <Eye aria-hidden className="size-[18px]" strokeWidth={1.5} />
          )}
        </button>
      </div>
      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-600">
          {locked && <strong className="block font-semibold">Account locked</strong>}
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        className="flex h-[46px] w-full items-center justify-center rounded-xl bg-[#8CC63F] text-[14.5px] font-semibold text-white shadow-[0_6px_16px_rgba(140,198,63,0.28)] transition hover:bg-[#7CB532] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
