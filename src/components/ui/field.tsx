import { useId, type InputHTMLAttributes, type ReactNode } from "react";

// CMP-2: label above, hint below, error replaces the hint in --low.
export const inputClass =
  "min-h-11 w-full rounded border border-field-line bg-control px-3 text-sm text-text aria-[invalid=true]:border-low disabled:opacity-60";

export function Field({
  label,
  hint,
  error,
  suffix,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Shown after the input, e.g. a unit. */
  suffix?: string;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          className={inputClass}
          aria-invalid={Boolean(error)}
          aria-describedby={note ? `${id}-note` : undefined}
          {...props}
        />
        {suffix && <span className="shrink-0 text-sm text-text-2">{suffix}</span>}
      </div>
      {note && (
        <p id={`${id}-note`} className={`text-xs ${error ? "text-low" : "text-muted"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
