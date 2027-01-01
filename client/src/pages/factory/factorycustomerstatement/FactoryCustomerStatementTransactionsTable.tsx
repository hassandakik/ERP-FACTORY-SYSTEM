import type { ReactNode } from "react";
import { formatUsdTrimmed } from "@/lib/moneyDisplay";
import type { BalanceEntry } from "@/pages/factory/factorycustomerstatement/statementHelpers";
import { formatNumber } from "@/lib/format";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { EmptyState } from "@/components/ui/page-state";
// Extracted from ./FactoryCustomerStatement.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { ExternalLink } from "lucide-react";
import { drCrClass } from "@/lib/balanceSide";

import { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import { labelled } from "../shared/factoryA11yProps";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

type StatementNoteProps = Pick<
  ReturnType<typeof useFactoryCustomerStatementState>,
  "recordChanges" | "rowNotes" | "saveRowNote" | "savingRowNote" | "setRowNotes"
> & { entry: ReturnType<typeof useFactoryCustomerStatementState>["filteredHistory"][number] };

function StatementNoteInput({
  entry,
  recordChanges,
  rowNotes,
  saveRowNote,
  savingRowNote,
  setRowNotes,
}: StatementNoteProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <input
      type="text"
      value={rowNotes[entry.id] ?? ""}
      onChange={(e) => typeof entry.id === "number" && setRowNotes((prev) => ({ ...prev, [entry.id]: e.target.value }))}
      onBlur={voidAsync(() => saveRowNote(entry.id, rowNotes[entry.id] ?? ""))}
      placeholder={typeof entry.id === "string" ? "—" : t("factory-sales.addNote")}
      disabled={!recordChanges.allowed || savingRowNote === entry.id || typeof entry.id === "string"}
      title={recordChanges.reason ?? undefined}
      className="w-full text-xs bg-transparent border border-border rounded-sm px-2 py-1 placeholder:text-muted-foreground/50 focus:outline-hidden focus:ring-1 focus:ring-ring disabled:opacity-50"
      {...labelled(t("factory-sales.note2"), `input-row-note-${entry.id}`)}
    />
  );
}

type HistoryEntry = StatementNoteProps["entry"];
type HistoryColumn = DataTableColumn<HistoryEntry>;

const isInvoice = (entry: HistoryEntry) => entry.referenceType === "INVOICE" && Boolean(entry.referenceId);

function documentColumns(
  formatDisplayDate: ReturnType<typeof useFactoryCustomerStatementState>["formatDisplayDate"]
): HistoryColumn[] {
  return [
    {
      id: "date",
      header: uiLabel("date"),
      className: "text-sm font-mono whitespace-nowrap",
      cellProps: (entry) => ({ "data-testid": `text-balance-date-${entry.id}` }),
      cell: (entry) => (entry.transactionDate ? formatDisplayDate(entry.transactionDate) : "-"),
    },
    {
      id: "type",
      header: uiLabel("type"),
      cellProps: (entry) => ({ "data-testid": `text-balance-type-${entry.id}` }),
      cell: (entry) => (
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="text-xs">
            {entry.transactionType}
          </Badge>
          {isInvoice(entry) && <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0" />}
        </div>
      ),
    },
    {
      id: "container",
      header: uiLabel("container"),
      className: "text-sm font-mono text-muted-foreground whitespace-nowrap",
      cellProps: (entry) => ({ "data-testid": `text-balance-container-${entry.id}` }),
      cell: (entry) => entry.containerNumber || "-",
    },
    {
      id: "destination",
      header: uiLabel("destination"),
      className: "text-sm text-muted-foreground",
      cellProps: (entry) => ({ "data-testid": `text-balance-destination-${entry.id}` }),
      cell: (entry) => entry.destination || "-",
    },
  ];
}

function figureColumns(t: typeof factorySalesText): HistoryColumn[] {
  const figure = (id: string, header: ReactNode, cell: HistoryColumn["cell"]): HistoryColumn => ({
    id,
    header,
    numeric: true,
    className: "font-mono text-sm",
    cellProps: (entry) => ({ "data-testid": `text-balance-${id}-${entry.id}` }),
    cell,
  });
  const money = (value: string | number | null | undefined) =>
    Number(value || 0) > 0 ? formatUsdTrimmed(Number(value)) : "-";
  return [
    figure("bales", uiLabel("bales"), (entry) =>
      entry.totalQtyBales != null ? formatNumber(entry.totalQtyBales) : "-"
    ),
    figure("kg", t("factory-sales.kg13"), (entry) =>
      entry.totalWeightKg != null ? formatNumber(entry.totalWeightKg) : "-"
    ),
    figure("debit", uiLabel("debit"), (entry) => money(entry.debitAmount)),
    figure("credit", uiLabel("credit"), (entry) => money(entry.creditAmount)),
    {
      ...figure("running", uiLabel("balance"), (entry) => formatUsdTrimmed(Math.abs(entry.runningBalance))),
      className: "font-mono font-semibold",
    },
    { id: "side", header: uiLabel("side"), cell: (entry) => <BadgeSection entry={entry} /> },
  ];
}

export function FactoryCustomerStatementTransactionsTable({
  filteredHistory,
  formatDisplayDate,
  hasFilters,
  navigate,
  recordChanges,
  rowNotes,
  saveRowNote,
  savingRowNote,
  setRowNotes,
}: Pick<
  ReturnType<typeof useFactoryCustomerStatementState>,
  | "filteredHistory"
  | "formatDisplayDate"
  | "hasFilters"
  | "navigate"
  | "recordChanges"
  | "rowNotes"
  | "saveRowNote"
  | "savingRowNote"
  | "setRowNotes"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <DataTable
      columns={[
        ...documentColumns(formatDisplayDate),
        ...figureColumns(t),
        {
          id: "note",
          header: t("factory-sales.note2"),
          headerClassName: "min-w-[160px]",
          className: "min-w-[160px]",
          phone: "wide",
          cellProps: () => ({ onClick: (e) => e.stopPropagation() }),
          cell: (entry) => (
            <StatementNoteInput
              entry={entry}
              recordChanges={recordChanges}
              rowNotes={rowNotes}
              saveRowNote={saveRowNote}
              savingRowNote={savingRowNote}
              setRowNotes={setRowNotes}
            />
          ),
        },
      ]}
      rows={filteredHistory}
      rowKey={(entry) => entry.id}
      rowProps={(entry) => ({
        "data-testid": `row-balance-${entry.id}`,
        className: isInvoice(entry) ? "cursor-pointer hover-elevate" : undefined,
        onClick: isInvoice(entry) ? () => navigate(`/factory/sales/invoices/${entry.referenceId}`) : undefined,
      })}
      emptyMessage={
        <div data-testid="text-no-transactions">
          <EmptyState title={hasFilters ? t("factory-sales.noRowsMatchThe") : t("factory-sales.noTransactionsYet")} />
        </div>
      }
      wrapperClassName="rounded-xl"
    />
  );
}

function BadgeSection({ entry }: { entry: BalanceEntry }) {
  return (
    <Badge variant="outline" className={`text-xs font-semibold ${drCrClass(entry.runningBalanceSide)}`}>
      {entry.runningBalanceSide}
    </Badge>
  );
}
