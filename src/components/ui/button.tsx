import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";

// CMP-1. One primary per view; label is a verb.
const variants = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "border border-field-line bg-surface text-text hover:bg-raised",
  ghost: "text-text hover:bg-raised",
  destructive: "border border-low bg-surface text-low hover:bg-raised",
};
const sizes = {
  default: "min-h-10 px-4 text-sm",
  lg: "min-h-12 px-5 text-base",
  kiosk: "min-h-kiosk min-w-kiosk px-6 text-base",
};

export type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
};

export function Button({
  variant = "secondary",
  size = "default",
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded font-semibold transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 aria-hidden className="size-5 animate-spin" strokeWidth={1.5} />}
      {children}
    </button>
  );
}
