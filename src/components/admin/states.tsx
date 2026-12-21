import { RotateCw } from "lucide-react";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

// CMP-8: error says what happened and offers Retry.
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Banner tone="error" className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <span>{message}</span>
      <Button onClick={onRetry} className="min-h-11">
        <RotateCw aria-hidden className="size-4" strokeWidth={1.5} />
        Retry
      </Button>
    </Banner>
  );
}

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-[28px] font-semibold leading-tight text-text sm:text-[30px]">
        {title}
      </h1>
      {children}
    </div>
  );
}

export function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (p: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-end gap-3 text-sm">
      <Button className="min-h-11" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="tabular-nums text-text-2">
        Page {page} of {pages}
      </span>
      <Button className="min-h-11" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  );
}
