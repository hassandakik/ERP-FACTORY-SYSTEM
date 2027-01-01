// Extracted from ./TransporterStatement.tsx
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { statementFields, statementKinds, statementLabels, statementValues } from "./statementHeaders";
import type { StatementRow } from "./types";
import { Skeleton } from "@/components/ui/skeleton";
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { statementLineProps, statementLines, statementTableColumns } from "./statementTableColumns";
import type { useTransporterStatementModel } from "./TransporterStatementModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transporterstatementCatalog } from "@/i18n/catalog/transporterstatement";

type Model = ReturnType<typeof useTransporterStatementModel>;
const statementColumns = defineLoadedTableColumns(statementFields, statementLabels, statementKinds, statementValues);
const noRows: StatementRow[] = [];

export function TransporterStatementTable({ m }: { m: Model }) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  return (
    <div className="flex-1 overflow-auto rounded-md border bg-card">
      {!m.selectedAccountId ? (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-muted-foreground print:hidden">
          <p className="text-sm">{t("transporterstatement.selectATransporterAccount")}</p>
        </div>
      ) : m.loadingStatement ? (
        <div className="p-4 space-y-2 print:hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : m.statementError ? (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-destructive print:hidden">
          <p className="text-sm font-medium">{t("transporterstatement.failedToLoadStatement")}</p>
          <p className="text-xs text-muted-foreground">
            {m.statementErrorObj?.message ?? t("transporterstatement.unknownError")}
          </p>
        </div>
      ) : (
        <StatementEntryViews key={m.statementFilterScope} m={m} />
      )}
    </div>
  );
}

function StatementEntryViews({ m }: { m: Model }) {
  const { t, tNode } = useModuleTranslation(transporterstatementCatalog);
  const fullRows = m.statement?.rows ?? noRows;
  const menus = useLoadedTableColumnMenus(fullRows, statementColumns, m.statementFilterScope, "transporter-statement");
  return (
    <>
      {menus.active && (
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-1 text-xs text-muted-foreground print:hidden">
          <span>
            {tNode("transporterstatement.showingOfEntriesBalances", {
              count: menus.filteredRows.length,
              count2: fullRows.length,
            })}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={menus.clear}>
            {t("transporterstatement.clearColumnFilters")}
          </Button>
        </div>
      )}
      <div className={menus.active ? "print:hidden" : undefined}>
        <StatementEntries m={m} rows={menus.filteredRows} renderHeader={menus.render} />
      </div>
      {menus.active && (
        <div className="hidden print:block">
          <StatementEntries m={m} rows={fullRows} printCopy />
        </div>
      )}
    </>
  );
}

type StatementMenus = ReturnType<
  typeof useLoadedTableColumnMenus<StatementRow, (typeof statementFields)[number]>
>["render"];

function StatementEntries({
  m,
  rows,
  printCopy = false,
  renderHeader,
}: {
  m: Model;
  rows: readonly StatementRow[];
  printCopy?: boolean;
  renderHeader?: StatementMenus;
}) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  const displayAmount = useDisplayUsdNumberFormatter();
  const noEntries = m.statement?.rows.length
    ? t("transporterstatement.noEntriesMatchThe")
    : t("transporterstatement.noEntriesForThe");
  return (
    <DataTable
      mobileLayout="scroll"
      columns={statementTableColumns({ m, printCopy, renderHeader, displayAmount })}
      rows={statementLines(m.statement, rows)}
      rowKey={(line) => (line.kind === "entry" ? line.entry.id : line.kind)}
      rowProps={(line) => statementLineProps(line, printCopy)}
      renderRowDetail={(line) =>
        line.kind === "opening" && rows.length === 0 ? (
          <p className="text-center text-muted-foreground py-10 text-sm">{noEntries}</p>
        ) : null
      }
      emptyMessage={noEntries}
    />
  );
}
