// Extracted from ./BalesHistory.tsx
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/formatNumber";

/** Server page controls; `total` is the server count of the (column-filtered) result. */
export function BalesHistoryPagination({
  page,
  pages,
  total,
  setPage,
}: {
  page: number;
  pages: number;
  total: number;
  setPage: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <div className="bales-modern-pagination flex items-center justify-between">
      <span className="text-sm text-muted-foreground">
        Page {page} of {pages} &mdash; {formatCount(total)} bales total
      </span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" onClick={() => setPage(page - 1)} disabled={page === 1}>
          <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
          Prev
        </Button>
        <Button variant="outline" size="sm" onClick={() => setPage(page + 1)} disabled={page >= pages}>
          Next
          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
      </div>
    </div>
  );
}
