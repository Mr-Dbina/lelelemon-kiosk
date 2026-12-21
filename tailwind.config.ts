import type { Config } from "tailwindcss";

// Colors come only from CSS variables in globals.css (Doc 3 Part B Section 2).
const v = (name: string) => `var(--${name})`;

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        page: v("page"),
        surface: v("surface"),
        raised: v("raised"),
        control: v("control"),
        text: v("text"),
        "text-2": v("text-2"),
        muted: v("muted"),
        line: v("line"),
        "field-line": v("field-line"),
        brand: v("brand"),
        "brand-hover": v("brand-hover"),
        "on-brand": v("on-brand"),
        "option-hover": v("option-hover"),
        wordmark: v("wordmark"),
        high: v("high"),
        "bar-high": v("bar-high"),
        normal: v("normal"),
        "bar-normal": v("bar-normal"),
        low: v("low"),
        "bar-low": v("bar-low"),
        "pastel-1": v("pastel-1"),
        "pastel-2": v("pastel-2"),
        "pastel-3": v("pastel-3"),
        "pastel-4": v("pastel-4"),
        charge: v("charge"),
        "charge-hover": v("charge-hover"),
        "on-charge": v("on-charge"),
      },
      boxShadow: { lift: "0 8px 24px var(--shadow)" },
      fontFamily: {
        display: ["Fredoka", "ui-rounded", "system-ui", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: { DEFAULT: "8px", lg: "12px" },
      minHeight: { kiosk: "56px" },
      minWidth: { kiosk: "56px" },
    },
  },
  plugins: [],
};

export default config;
