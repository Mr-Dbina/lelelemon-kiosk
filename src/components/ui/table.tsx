import type { ComponentProps, HTMLAttributes, ReactNode } from "react";

// CMP-5: sticky header, row hover; scrolls sideways inside its container on narrow screens.
export function Table({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="max-h-[70vh] overflow-auto rounded border border-line bg-surface">
      <table aria-label={label} className="w-full border-collapse text-left text-sm">
        {children}
      </table>
    </div>
  );
}

export function Th({ className = "", ...props }: HTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`sticky top-0 z-10 whitespace-nowrap border-b border-line bg-raised px-4 py-3 text-xs font-semibold text-text-2 ${className}`}
      {...props}
    />
  );
}

export function Td({ className = "", ...props }: ComponentProps<"td">) {
  return <td className={`border-b border-line px-4 py-2 align-middle ${className}`} {...props} />;
}

export const rowClass = "hover:bg-raised";
