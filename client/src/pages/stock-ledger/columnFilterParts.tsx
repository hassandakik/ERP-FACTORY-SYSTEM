import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Shown only while header rules are active. Toolbar totals and exports keep the full scope. */
export function FilteredNote({
  shown,
  total,
  clear,
  testId,
}: {
  shown: number;
  total: number;
  clear: () => void;
  testId: string;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid={testId}>
      <span>
        Showing {shown} of {total}. Totals and exports still cover every row above the column filters.
      </span>
      <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={clear}>
        Clear column filters
      </Button>
    </div>
  );
}

/** Phone filter strip; pass the page's own phone breakpoint so it shows exactly when the cards do. */
export function MobileFilters({
  testId,
  className = "sm:hidden phone-land:flex",
  children,
}: {
  testId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("mb-2 flex flex-wrap gap-1", className)}
      role="toolbar"
      aria-label="Column filters"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

export function NoMatches({ colSpan }: { colSpan: number }) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="py-6 text-center text-sm text-muted-foreground">
        No rows match the column filters
      </TableCell>
    </TableRow>
  );
}

/**
 * One filter toolbar for grid-style reports whose coloured header cannot host a
 * menu. It is the only control set on every screen size, so phone and desktop
 * always apply the same rules.
 */
export function ColumnFilterToolbar({
  testId,
  label,
  children,
}: {
  testId: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="mb-2 flex flex-wrap gap-1" role="toolbar" aria-label={label} data-testid={testId}>
      {children}
    </div>
  );
}
