import type { ReactNode } from "react";
import { ChevronDown, Filter } from "lucide-react";
import { PhoneFilterMenus, PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockLedgerCatalog } from "@/i18n/catalog/stock-ledger";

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
  const { t, tNode } = useModuleTranslation(stockLedgerCatalog);

  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid={testId}>
      <span>{tNode("stock-ledger.columnFilterParts.showingOfTotalsAndExportsStill", { shown, total })}</span>
      <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={clear}>
        {t("stock-ledger.columnFilterParts.clearColumnFilters")}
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
  const { t } = useModuleTranslation(stockLedgerCatalog);

  return (
    <div
      className={cn("mb-2 flex flex-wrap gap-1", className)}
      role="toolbar"
      aria-label={t("stock-ledger.columnFilterParts.columnFilters")}
      data-testid={testId}
    >
      <PhoneFilterMenus>{children}</PhoneFilterMenus>
    </div>
  );
}

/** The "no rows match the column filters" words alone, for a DataTable's `emptyMessage`. */
export function FilterNoMatchesMessage() {
  const { t } = useModuleTranslation(stockLedgerCatalog);
  return <>{t("stock-ledger.columnFilterParts.noRowsMatchTheColumnFilters")}</>;
}

export function NoMatches({ colSpan }: { colSpan: number }) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="py-6 text-center text-sm text-muted-foreground">
        <FilterNoMatchesMessage />
      </TableCell>
    </TableRow>
  );
}

/**
 * Reports with a separate filter toolbar use one disclosure instead of repeating
 * the table's column names. Card and empty-result layouts can show the controls
 * immediately when there are no visible column headings.
 */
export function ColumnFilterToolbar({
  testId,
  label,
  children,
  compact = true,
}: {
  testId?: string;
  label: string;
  children: ReactNode;
  compact?: boolean;
}) {
  const { t } = useModuleTranslation(stockLedgerCatalog);
  if (!compact) {
    return (
      <PhoneFilterRow className="mb-2" role="toolbar" aria-label={label} data-testid={testId}>
        {children}
      </PhoneFilterRow>
    );
  }
  const toolbar = (
    <div className="mb-2 flex flex-wrap gap-1" role="toolbar" aria-label={label} data-testid={testId}>
      {children}
    </div>
  );
  return (
    <details className="group mb-2">
      <summary
        aria-label={label}
        data-testid={testId ? `${testId}-toggle` : undefined}
        className="inline-flex cursor-pointer list-none items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
      >
        <Filter className="h-4 w-4" aria-hidden="true" />
        {t("stock-ledger.columnFilterParts.columnFilters")}
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-2">{toolbar}</div>
    </details>
  );
}
