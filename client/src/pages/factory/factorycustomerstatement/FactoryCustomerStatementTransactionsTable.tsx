import { formatUsdTrimmed } from "@/lib/moneyDisplay";
import type { BalanceEntry } from "@/pages/factory/factorycustomerstatement/statementHelpers";
import { formatNumber } from "@/lib/format";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { EmptyState } from "@/components/ui/page-state";
import { DirectoryChunks } from "@/components/DirectoryChunks";
// Extracted from ./FactoryCustomerStatement.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExternalLink } from "lucide-react";
import { drCrClass } from "@/lib/balanceSide";

import { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import { labelled } from "../shared/factoryA11yProps";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type StatementNoteProps = Pick<
  ReturnType<typeof useFactoryCustomerStatementState>,
  "recordChanges" | "rowNotes" | "saveRowNote" | "savingRowNote" | "setRowNotes"
> & { entry: ReturnType<typeof useFactoryCustomerStatementState>["filteredHistory"][number] };

function StatementNoteCell({
  entry,
  recordChanges,
  rowNotes,
  saveRowNote,
  savingRowNote,
  setRowNotes,
}: StatementNoteProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableCell className="min-w-[160px]" data-mobile-cell="wide" onClick={(e) => e.stopPropagation()}>
      <input
        type="text"
        value={rowNotes[entry.id] ?? ""}
        onChange={(e) =>
          typeof entry.id === "number" && setRowNotes((prev) => ({ ...prev, [entry.id]: e.target.value }))
        }
        onBlur={voidAsync(() => saveRowNote(entry.id, rowNotes[entry.id] ?? ""))}
        placeholder={typeof entry.id === "string" ? "—" : t("factory-sales.addNote")}
        disabled={!recordChanges.allowed || savingRowNote === entry.id || typeof entry.id === "string"}
        title={recordChanges.reason ?? undefined}
        className="w-full text-xs bg-transparent border border-border rounded-sm px-2 py-1 placeholder:text-muted-foreground/50 focus:outline-hidden focus:ring-1 focus:ring-ring disabled:opacity-50"
        {...labelled(t("factory-sales.note2"), `input-row-note-${entry.id}`)}
      />
    </TableCell>
  );
}

function TransactionHeaders() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableHeader className="sticky top-0 z-30">
      <TableRow className="bg-muted border-b-2 border-border/60 hover:bg-muted">
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("date")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("type")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("container")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("destination")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("bales")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {t("factory-sales.kg13")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("debit")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("credit")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("balance")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {uiLabel("side")}
        </TableHead>
        <TableHead className="min-w-[160px] text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {t("factory-sales.note2")}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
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
    <div className="rounded-xl border overflow-hidden table-responsive">
      <Table mobileLayout="cards" data-mobile-card-density="compact">
        <TransactionHeaders />
        {filteredHistory.length === 0 ? (
          <TableBody>
            <TableRow>
              <TableCell
                colSpan={11}
                className="text-center text-muted-foreground py-8"
                data-testid="text-no-transactions"
              >
                <EmptyState
                  title={hasFilters ? t("factory-sales.noRowsMatchThe") : t("factory-sales.noTransactionsYet")}
                />
              </TableCell>
            </TableRow>
          </TableBody>
        ) : (
          <DirectoryChunks
            table
            columns={11}
            count={filteredHistory.length}
            render={(start, end) =>
              filteredHistory.slice(start, end).map((entry) => {
                const isInvoice = entry.referenceType === "INVOICE" && entry.referenceId;
                return (
                  <TableRow
                    key={entry.id}
                    data-testid={`row-balance-${entry.id}`}
                    className={isInvoice ? "cursor-pointer hover-elevate" : undefined}
                    onClick={isInvoice ? () => navigate(`/factory/sales/invoices/${entry.referenceId}`) : undefined}
                  >
                    <TableCell
                      className="text-sm font-mono whitespace-nowrap"
                      data-testid={`text-balance-date-${entry.id}`}
                    >
                      {entry.transactionDate ? formatDisplayDate(entry.transactionDate) : "-"}
                    </TableCell>
                    <TableCell data-testid={`text-balance-type-${entry.id}`}>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-xs">
                          {entry.transactionType}
                        </Badge>
                        {isInvoice && <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0" />}
                      </div>
                    </TableCell>
                    <TableCell
                      className="text-sm font-mono text-muted-foreground whitespace-nowrap"
                      data-testid={`text-balance-container-${entry.id}`}
                    >
                      {entry.containerNumber || "-"}
                    </TableCell>
                    <TableCell
                      className="text-sm text-muted-foreground"
                      data-testid={`text-balance-destination-${entry.id}`}
                    >
                      {entry.destination || "-"}
                    </TableCell>
                    <TableCell className="text-end font-mono text-sm" data-testid={`text-balance-bales-${entry.id}`}>
                      {entry.totalQtyBales != null ? formatNumber(entry.totalQtyBales) : "-"}
                    </TableCell>
                    <TableCell className="text-end font-mono text-sm" data-testid={`text-balance-kg-${entry.id}`}>
                      {entry.totalWeightKg != null ? formatNumber(entry.totalWeightKg) : "-"}
                    </TableCell>
                    <TableCell className="text-end font-mono text-sm" data-testid={`text-balance-debit-${entry.id}`}>
                      {Number(entry.debitAmount || 0) > 0 ? formatUsdTrimmed(Number(entry.debitAmount)) : "-"}
                    </TableCell>
                    <TableCell className="text-end font-mono text-sm" data-testid={`text-balance-credit-${entry.id}`}>
                      {Number(entry.creditAmount || 0) > 0 ? formatUsdTrimmed(Number(entry.creditAmount)) : "-"}
                    </TableCell>
                    <TableCell
                      className="text-end font-mono font-semibold"
                      data-testid={`text-balance-running-${entry.id}`}
                    >
                      {formatUsdTrimmed(Math.abs(entry.runningBalance))}
                    </TableCell>
                    <TableCell>
                      <BadgeSection entry={entry} />
                    </TableCell>
                    <StatementNoteCell
                      entry={entry}
                      recordChanges={recordChanges}
                      rowNotes={rowNotes}
                      saveRowNote={saveRowNote}
                      savingRowNote={savingRowNote}
                      setRowNotes={setRowNotes}
                    />
                  </TableRow>
                );
              })
            }
          />
        )}
      </Table>
    </div>
  );
}

function BadgeSection({ entry }: { entry: BalanceEntry }) {
  return (
    <Badge variant="outline" className={`text-xs font-semibold ${drCrClass(entry.runningBalanceSide)}`}>
      {entry.runningBalanceSide}
    </Badge>
  );
}
