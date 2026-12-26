// Extracted from ./TransporterStatement.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { statementFields, statementKinds, statementLabels, statementValues } from "./statementHeaders";
import type { StatementRow } from "./types";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { today } from "./utils";
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { StatusBadge } from "./components/StatusBadge";
import { DueDateCell } from "./components/DueDateCell";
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

/** Balance before the first entry. */
function OpeningBalanceRow({
  fmtNum,
  openingBalance,
}: {
  fmtNum: (value: string | null | undefined) => string;
  openingBalance: NonNullable<Model["statement"]>["openingBalance"];
}) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  return (
    <TableRow className="bg-muted/30 text-xs text-muted-foreground italic">
      <TableCell></TableCell>
      <TableCell>{t("transporterstatement.openingBalance")}</TableCell>
      <TableCell></TableCell>
      <TableCell></TableCell>
      <TableCell></TableCell>
      <TableCell className="text-end tabular-nums font-medium text-foreground not-italic">
        {fmtNum(openingBalance)}
      </TableCell>
      <TableCell></TableCell>
      <TableCell></TableCell>
    </TableRow>
  );
}

function StatementEntries({
  m,
  rows,
  printCopy = false,
  renderHeader,
}: {
  m: Model;
  rows: readonly StatementRow[];
  printCopy?: boolean;
  renderHeader?: ReturnType<typeof useLoadedTableColumnMenus<StatementRow, (typeof statementFields)[number]>>["render"];
}) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  const displayAmount = useDisplayUsdNumberFormatter();
  const fmtNum = (value: string | null | undefined) => (value == null || value === "" ? "—" : displayAmount(value));
  const fmtAmt = (value: string | null) => (value && Number(value) !== 0 ? displayAmount(value) : "");
  const renderTableHead = () => (
    <TableRow>
      <TableHead className="w-[90px]">{renderHeader?.("date", "desktop") ?? statementLabels.date}</TableHead>
      <TableHead>{renderHeader?.("description", "desktop") ?? statementLabels.description}</TableHead>
      <TableHead className="w-[110px]">{renderHeader?.("plate", "desktop") ?? statementLabels.plate}</TableHead>
      <TableHead className="w-[110px] text-end">
        {renderHeader?.("debit", "desktop") ?? statementLabels.debit}
      </TableHead>
      <TableHead className="w-[110px] text-end">
        {renderHeader?.("credit", "desktop") ?? statementLabels.credit}
      </TableHead>
      <TableHead className="w-[120px] text-end">
        {renderHeader?.("balance", "desktop") ?? statementLabels.balance}
      </TableHead>
      <TableHead className="w-[150px]">{renderHeader?.("due", "desktop") ?? statementLabels.due}</TableHead>
      <TableHead className="w-[110px]">{renderHeader?.("status", "desktop") ?? statementLabels.status}</TableHead>
    </TableRow>
  );
  return (
    <Table mobileLayout="scroll">
      <TableHeader>{renderTableHead()}</TableHeader>
      <TableBody>
        {/* Opening balance row */}
        {m.statement && <OpeningBalanceRow fmtNum={fmtNum} openingBalance={m.statement.openingBalance} />}
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={8} className="text-center text-muted-foreground py-10 text-sm">
              {m.statement?.rows.length
                ? t("transporterstatement.noEntriesMatchThe")
                : t("transporterstatement.noEntriesForThe")}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => <StatementEntryRow key={row.id} {...{ row, m, printCopy, fmtAmt, fmtNum }} />)
        )}

        {/* Closing balance row */}
        {m.statement?.rows && m.statement.rows.length > 0 && (
          <TableRow className="bg-muted/30 font-semibold text-xs summary-row">
            <TableCell></TableCell>
            <TableCell className="text-muted-foreground italic">{t("transporterstatement.closingBalance")}</TableCell>
            <TableCell></TableCell>
            <TableCell className="text-end tabular-nums text-destructive">
              {fmtNum(String(m.stats?.totalDebit ?? 0))}
            </TableCell>
            <TableCell className="text-end tabular-nums text-success-soft-foreground">
              {fmtNum(String(m.stats?.totalCredit ?? 0))}
            </TableCell>
            <TableCell
              className={cn(
                "text-end tabular-nums",
                m.closingBal > 0
                  ? "text-warning-soft-foreground"
                  : m.closingBal < 0
                    ? "text-success-soft-foreground"
                    : ""
              )}
            >
              {fmtNum(m.statement.closingBalance)}
              {m.closingBal !== 0 && (
                <span className="ms-1 font-normal text-xs text-muted-foreground">
                  {m.closingBal > 0 ? t("transporterstatement.cr") : t("transporterstatement.dr")}
                </span>
              )}
            </TableCell>
            <TableCell></TableCell>
            <TableCell></TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

function StatementEntryRow({
  row,
  m,
  printCopy,
  fmtAmt,
  fmtNum,
}: {
  row: StatementRow;
  m: Model;
  printCopy: boolean;
  fmtAmt: (value: string | null) => string;
  fmtNum: (value: string | null | undefined) => string;
}) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  const bal = parseFloat(row.runningBalance);
  const isOverdue = row.dateToBePaid && row.dateToBePaid < today() && row.status && row.status !== "paid";
  const isPaid = row.status === "paid";
  const renderDueDateCell = () =>
    m.isViewer || printCopy ? (
      <span className="text-sm">
        {row.dateToBePaid ? m.formatDate(row.dateToBePaid) : "—"}
        {printCopy && !m.isViewer && row.dateToBePaid && row.hasManualDueDate && (
          <span className="ms-1 text-xs text-muted-foreground">{t("transporterstatement.manual")}</span>
        )}
      </span>
    ) : (
      <DueDateCell row={row} onSave={m.handleDueDateSave} />
    );
  return (
    <TableRow
      className={cn(isOverdue ? "bg-destructive/5" : "", isPaid ? "opacity-50" : "")}
      data-testid={printCopy ? undefined : `row-statement-${row.id}`}
    >
      <TableCell className="text-sm tabular-nums whitespace-nowrap">{m.formatDate(row.date)}</TableCell>
      <TableCell className="text-sm max-w-[260px]">
        <div className="truncate" title={row.description}>
          {row.description || row.narration || row.voucherNumber}
        </div>
      </TableCell>
      <TableCell className="text-sm">
        {row.numberPlate ? (
          <Badge variant="outline" className="font-mono text-xs">
            {row.numberPlate}
          </Badge>
        ) : row.containerNumber ? (
          <span className="text-xs text-muted-foreground">{row.containerNumber}</span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-end tabular-nums text-sm text-destructive">{fmtAmt(row.debit)}</TableCell>
      <TableCell className="text-end tabular-nums text-sm text-success-soft-foreground">{fmtAmt(row.credit)}</TableCell>
      <TableCell
        className={cn(
          "text-end tabular-nums text-sm font-medium",
          bal > 0 ? "text-warning-soft-foreground" : bal < 0 ? "text-success-soft-foreground" : "text-muted-foreground"
        )}
      >
        {fmtNum(row.runningBalance)}
      </TableCell>
      <TableCell>{renderDueDateCell()}</TableCell>
      <TableCell>
        <StatusBadge status={row.status} paidAmount={row.paidAmount} total={row.credit} />
      </TableCell>
    </TableRow>
  );
}
