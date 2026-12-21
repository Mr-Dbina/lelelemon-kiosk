"use client";

import { useState, type FormEvent, type InputHTMLAttributes } from "react";

type Field = "username" | "currentPassword" | "newPassword" | "confirmPassword";
type Errors = Partial<Record<Field | "form", string>>;

const input =
  "h-10 w-full rounded border border-field-line bg-control px-3 text-sm text-text aria-[invalid=true]:border-low";

export function AccountForm({ username }: { username: string }) {
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(
      (["username", "currentPassword", "newPassword", "confirmPassword"] as const).map((k) => [
        k,
        String(form.get(k) ?? ""),
      ]),
    ) as Record<Field, string>;

    const local: Errors = {};
    if (!values.currentPassword) local.currentPassword = "Enter your current password.";
    if (values.newPassword.length < 8) local.newPassword = "Use at least 8 characters.";
    if (values.confirmPassword !== values.newPassword)
      local.confirmPassword = "Passwords do not match.";
    setErrors(local);
    if (Object.keys(local).length) return;

    setPending(true);
    try {
      const res = await fetch("/api/v1/admin/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: values.username,
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        }),
      });
      const body = await res.json();
      if (body.success) {
        window.location.assign("/admin"); // FLOW-6 step 2 → dashboard
        return;
      }
      if (res.status === 401 && body.error?.code === "UNAUTHORIZED") {
        window.location.assign("/admin/login?next=/admin/settings");
        return;
      }
      const next: Errors = {};
      for (const d of body.error?.details ?? []) next[d.field as Field] = d.message;
      if (body.error?.code === "WRONG_PASSWORD") next.currentPassword = body.error.message;
      if (!Object.keys(next).length)
        next.form = body.error?.message ?? "Something went wrong. Please try again.";
      setErrors(next);
    } catch {
      setErrors({ form: "Something went wrong. Please try again." });
    }
    setPending(false);
  }

  const field = (name: Field, label: string, props: InputHTMLAttributes<HTMLInputElement>) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-text">
        {label}
      </label>
      <input
        id={name}
        name={name}
        className={input}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        {...props}
      />
      {errors[name] && (
        <p id={`${name}-error`} className="text-xs text-low">
          {errors[name]}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {errors.form && (
        <div role="alert" className="rounded border border-low px-3 py-2 text-sm text-low">
          {errors.form}
        </div>
      )}
      {field("username", "Username", {
        defaultValue: username,
        autoComplete: "username",
        autoCapitalize: "none",
        spellCheck: false,
        required: true,
      })}
      {field("currentPassword", "Current password", {
        type: "password",
        autoComplete: "current-password",
        required: true,
      })}
      {field("newPassword", "New password", {
        type: "password",
        autoComplete: "new-password",
        minLength: 8,
        required: true,
      })}
      {field("confirmPassword", "Confirm new password", {
        type: "password",
        autoComplete: "new-password",
        required: true,
      })}
      <p className="text-xs text-muted">
        At least 8 characters. Saving signs out your other devices.
      </p>
      <button
        type="submit"
        disabled={pending}
        className="h-10 self-start rounded bg-brand px-4 font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save account"}
      </button>
    </form>
  );
}
