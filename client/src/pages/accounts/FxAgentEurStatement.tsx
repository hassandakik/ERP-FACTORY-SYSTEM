import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import {
  FxAgentEurStatementAlertDialogSection,
  FxAgentEurStatementDialogSection,
  eur,
  fxEurStatementUrl,
} from "./fxEurStatementUrl";
import { FxAgentEurStatementToolbar } from "./FxAgentEurStatementToolbar";
import { useFxAgentEurStatementModel } from "./useFxAgentEurStatementModel";
import { FxAgentEurStatementTableHeader } from "./FxAgentEurStatementTableHeader";
import { FxAgentEurOpeningBalanceRow } from "./FxAgentEurOpeningBalanceRow";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { EurOperation } from "./fxEurStatementUrlTypes";
export { fxEurStatementUrl } from "./fxEurStatementUrl";

const eurStatementColumns = defineLoadedTableColumns(
  ["date", "particulars", "type", "notes"] as const,
  { date: "Date", particulars: "Particulars", type: "Type", notes: "Notes" },
  { date: "date", particulars: "text", type: "text", notes: "text" },
  {
    date: (row: EurOperation) => row.date || null,
    particulars: (row: EurOperation) => row.description || null,
    type: (row: EurOperation) =>
      row.kind === "EUR_SETTLEMENT" ? "Payment" : row.kind === "USD_TO_EUR" ? "Conversion" : "Reversal",
    notes: (row: EurOperation) => row.detail || null,
  }
);
const noEurOperations: EurOperation[] = [];

/** Native EUR operations only; historical USD GL is shown in the other tab. */
export function FxAgentEurStatement(props: {
  walletId: number;
  periodFilter: PeriodFilterValue;
  hideBalances: boolean;
}) {
  const statementState = useFxAgentEurStatementModel(props);
  const {
    confirmDelete,
    data,
    deleteMutation,
    error,
    hideBalances,
    isPending,
    periodFilter,
    recordChanges,
    reverseId,
    reverseMutation,
    reverseReason,
    selectedIds,
    selectedPayments,
    setConfirmDelete,
    setReverseId,
    setReverseReason,
    setSelectedIds,
    setShowDeleted,
    showDeleted,
    toggle,
    walletId,
  } = statementState;

  const fullOperations = data?.rows ?? noEurOperations;
  const headers = useLoadedTableColumnMenus(
    fullOperations,
    eurStatementColumns,
    `fx-eur:${walletId}:${periodFilter.fromDate ?? ""}:${periodFilter.toDate ?? ""}:${showDeleted}`,
    "fx-agent-eur",
    () => setSelectedIds(new Set())
  );

  if (isPending) return <Skeleton className="h-44 w-full" />;
  if (error)
    return (
      <div role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
        {error.message}
      </div>
    );
  if (!data) return null;

  const format = (amount: string) => (hideBalances ? "••••" : "EUR " + eur(amount));
  const operations = headers.filteredRows;
  const visibleSelectable = operations.filter(
    (op) => recordChanges.allowed && op.kind === "EUR_SETTLEMENT" && !op.deleted && op.voucherId != null
  );
  const visibleAllSelected = visibleSelectable.length > 0 && visibleSelectable.every((op) => selectedIds.has(op.id));
  const exportUrl = (extension: string) => fxEurStatementUrl(walletId, periodFilter, extension, showDeleted);

  return (
    <section className="space-y-3" data-testid="fx-agent-eur-statement">
      <FxAgentEurStatementToolbar
        data={data}
        selectedPayments={selectedPayments}
        deleteMutation={deleteMutation}
        setConfirmDelete={setConfirmDelete}
        showDeleted={showDeleted}
        setShowDeleted={setShowDeleted}
        setSelectedIds={setSelectedIds}
        exportUrl={exportUrl}
      />

      {headers.active && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs text-muted-foreground">
          <span>
            Showing {operations.length} of {data.rows.length} operations. Running balances, totals and exports still
            cover the full authorized period.
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={headers.clear}>
            Clear column filters
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-1 md:hidden print:hidden" aria-label="EUR statement column filters">
        {eurStatementColumns.fields.map((field) => headers.render(field, "mobile"))}
      </div>

      {!hideBalances && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="fx-agent-eur-summary">
          {(
            [
              ["Transactions", String(data.rows.filter((op) => !op.deleted).length)],
              ["EUR Debit", data.totalEurIn],
              ["EUR Credit", data.totalEurOut],
              ["EUR Closing", data.closingEur],
            ] as const
          ).map(([label, amount]) => (
            <Card key={label} className="bg-muted/20">
              <CardContent className="p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="font-mono text-base font-semibold tabular-nums">
                  {label === "Transactions" ? amount : format(amount)}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div
        className="rounded-xl border overflow-auto max-h-[70vh] hidden md:block"
        data-testid="fx-agent-eur-scroll-region"
      >
        <Table mobileLayout="cards">
          <FxAgentEurStatementTableHeader
            recordChanges={recordChanges}
            allSelected={visibleAllSelected}
            selectable={visibleSelectable}
            setSelectedIds={setSelectedIds}
            hideBalances={hideBalances}
            renderHeader={headers.render}
          />
          <TableBody>
            <FxAgentEurOpeningBalanceRow hideBalances={hideBalances} format={format} data={data} />
            {operations.map((op) => {
              const canDelete =
                recordChanges.allowed && op.kind === "EUR_SETTLEMENT" && !op.deleted && op.voucherId != null;
              const canReverse = recordChanges.allowed && op.kind === "USD_TO_EUR" && !op.deleted;
              return (
                <TableRow
                  key={op.id}
                  className={op.deleted ? "opacity-55" : undefined}
                  data-testid={"fx-agent-eur-operation-" + op.id}
                >
                  <TableCell>
                    {canDelete && (
                      <Checkbox
                        checked={selectedIds.has(op.id)}
                        onCheckedChange={() => toggle(op.id)}
                        aria-label={"Select EUR payment " + op.id}
                      />
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{op.date}</TableCell>
                  <TableCell className={"font-medium text-sm " + (op.deleted ? "line-through" : "")}>
                    {op.description}
                    <p className="text-xs text-muted-foreground">
                      {op.kind === "EUR_SETTLEMENT" ? "Payment" : op.kind === "USD_TO_EUR" ? "Conversion" : "Reversal"}
                    </p>
                    {canReverse && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          setReverseReason("");
                          setReverseId(op.id);
                        }}
                        data-testid={"fx-agent-eur-reverse-" + op.id}
                      >
                        <RotateCcw className="w-3 h-3 mr-1" /> Reverse conversion
                      </Button>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {op.detail && <div className="max-w-[380px] break-words">{op.detail}</div>}
                    <div>
                      USD/EUR {Number(op.rateUsdPerEur).toFixed(4)}
                      {op.voucherId ? " · Voucher #" + op.voucherId : ""}
                    </div>
                    {op.deleted && <span className="font-semibold">Deleted · Excluded from balances</span>}
                  </TableCell>
                  {!hideBalances && (
                    <TableCell className="text-right font-mono whitespace-nowrap">
                      {Number(op.eurIn) > 0 ? format(op.eurIn) : "—"}
                    </TableCell>
                  )}
                  {!hideBalances && (
                    <TableCell className="text-right font-mono whitespace-nowrap">
                      {Number(op.eurOut) > 0 ? format(op.eurOut) : "—"}
                    </TableCell>
                  )}
                  {!hideBalances && (
                    <TableCell className="text-right font-mono font-semibold whitespace-nowrap">
                      {op.deleted ? "—" : format(op.balance)}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
            {operations.length === 0 && (
              <TableRow>
                <TableCell colSpan={hideBalances ? 4 : 7} className="text-center py-6 text-sm text-muted-foreground">
                  No EUR transactions in this period.
                </TableCell>
              </TableRow>
            )}
            <TableRow className="bg-muted/50 font-semibold">
              <TableCell />
              <TableCell colSpan={3}>Closing Balance</TableCell>
              {!hideBalances && (
                <>
                  <TableCell className="text-right font-mono">{format(data.totalEurIn)}</TableCell>
                  <TableCell className="text-right font-mono">{format(data.totalEurOut)}</TableCell>
                  <TableCell className="text-right font-mono">{format(data.closingEur)}</TableCell>
                </>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <div className="space-y-2 md:hidden" data-testid="fx-agent-eur-mobile-rows">
        <div className="rounded-lg border bg-muted/20 p-3 flex items-center justify-between text-sm">
          <span>Opening Balance</span>
          <span className="font-mono font-semibold">{format(data.openingEur)}</span>
        </div>
        {operations.map((op) => {
          const canDelete =
            recordChanges.allowed && op.kind === "EUR_SETTLEMENT" && !op.deleted && op.voucherId != null;
          return (
            <div key={op.id} className={"rounded-lg border p-3 space-y-2 text-sm " + (op.deleted ? "opacity-55" : "")}>
              <div className="flex items-start gap-2">
                {canDelete && (
                  <Checkbox
                    checked={selectedIds.has(op.id)}
                    onCheckedChange={() => toggle(op.id)}
                    aria-label={"Select EUR payment " + op.id}
                  />
                )}
                <div className="flex-1">
                  <p className="text-xs text-muted-foreground">
                    {op.date} ·{" "}
                    {op.kind === "EUR_SETTLEMENT" ? "Payment" : op.kind === "USD_TO_EUR" ? "Conversion" : "Reversal"}
                  </p>
                  <p className="font-medium">{op.description}</p>
                </div>
                <MobileReverseButton
                  op={op}
                  allowed={recordChanges.allowed}
                  onReverse={() => {
                    setReverseReason("");
                    setReverseId(op.id);
                  }}
                />
              </div>
              {op.detail && <p className="text-xs text-muted-foreground">{op.detail}</p>}
              <p className="text-xs text-muted-foreground">
                USD/EUR {Number(op.rateUsdPerEur).toFixed(4)}
                {op.voucherId ? " · Voucher #" + op.voucherId : ""}
              </p>
              {op.deleted && <p className="text-xs font-semibold">Deleted · Excluded from balances</p>}
              {!hideBalances && (
                <div className="flex justify-between font-mono text-xs">
                  <span>{Number(op.eurIn) > 0 ? "+ " + format(op.eurIn) : "− " + format(op.eurOut)}</span>
                  <span className="font-semibold">{op.deleted ? "—" : format(op.balance)}</span>
                </div>
              )}
            </div>
          );
        })}
        {operations.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">No EUR transactions in this period.</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Native EUR is not additional USD cash. Deleted payments are retained in the audit log and excluded from
        balances.
      </p>

      <FxAgentEurStatementAlertDialogSection
        confirmDelete={confirmDelete}
        deleteMutation={deleteMutation}
        selectedPayments={selectedPayments}
        setConfirmDelete={setConfirmDelete}
      />

      <FxAgentEurStatementDialogSection
        reverseId={reverseId}
        reverseMutation={reverseMutation}
        reverseReason={reverseReason}
        setReverseId={setReverseId}
        setReverseReason={setReverseReason}
      />
    </section>
  );
}

/** The mobile card's reverse action, offered only on live USD→EUR conversions the user may change. */
function MobileReverseButton(props: {
  op: { kind: string; deleted?: boolean };
  allowed: boolean;
  onReverse: () => void;
}) {
  if (!props.allowed || props.op.kind !== "USD_TO_EUR" || props.op.deleted) return null;
  return (
    <Button size="sm" variant="outline" aria-label="Reverse conversion" onClick={props.onReverse}>
      <RotateCcw className="w-4 h-4" />
    </Button>
  );
}
