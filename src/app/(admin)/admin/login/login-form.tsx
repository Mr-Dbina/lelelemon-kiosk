"use client";

import { useState, type FormEvent } from "react";

const input =
  "h-10 w-full rounded border border-field-line bg-control px-3 text-sm text-text placeholder:text-muted";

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
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {error && (
        <div role="alert" className="rounded border border-low px-3 py-2 text-sm text-low">
          {locked && <strong className="block font-semibold">Account locked</strong>}
          {error}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor="username" className="text-sm font-medium text-text">
          Username
        </label>
        <input
          id="username"
          name="username"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          className={input}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="password" className="text-sm font-medium text-text">
          Password
        </label>
        <div className="flex gap-2">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            className={input}
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-controls="password"
            aria-pressed={showPassword}
            className="h-10 shrink-0 rounded border border-field-line px-3 text-sm text-text hover:bg-raised"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded bg-brand font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
