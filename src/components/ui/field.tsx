import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { sanitizeNumber } from "@/lib/numeric";

// CMP-2: label above, hint below, error replaces the hint in --low.
// Focus: dark border plus a soft brand ring instead of the global 2 px outline (no double edge).
export const inputClass =
  "min-h-11 w-full rounded border border-field-line bg-control px-3 text-sm text-text transition-shadow duration-150 ease-out focus-visible:border-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand aria-[invalid=true]:border-low disabled:opacity-60";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Shown after the input, e.g. a unit. */
  suffix?: string;
};

export function Field({ label, hint, error, suffix, className = "", ...props }: FieldProps) {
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

/**
 * Field that only accepts numbers: whole by default, `decimals` places when set, a leading "-" only
 * when `negative`. Typing and pasting both go through sanitizeNumber.
 */
export function NumberField({
  value,
  onValueChange,
  decimals = 0,
  negative = false,
  ...props
}: Omit<FieldProps, "value" | "onChange" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
  decimals?: number;
  negative?: boolean;
}) {
  return (
    <Field
      {...props}
      type="text"
      // Phone number pads have no minus key, so signed fields get the text keyboard.
      inputMode={negative ? "text" : decimals > 0 ? "decimal" : "numeric"}
      autoComplete="off"
      value={value}
      onChange={(e) => onValueChange(sanitizeNumber(e.target.value, { decimals, negative }))}
    />
  );
}
