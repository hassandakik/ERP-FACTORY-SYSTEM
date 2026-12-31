import { ErrorText } from "@/components/error-help/ErrorText";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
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
import { MobileEurOperations } from "./MobileEurOperations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog, AccountsMessage, accountsText } from "@/i18n/catalog/accounts";
export { fxEurStatementUrl } from "./fxEurStatementUrl";

const eurStatementColumns = defineLoadedTableColumns(
  ["date", "particulars", "type", "notes"] as const,
  {
    get date() {
      return accountsText("accounts.date");
    },
    get particulars() {
      return accountsText("accounts.particulars");
    },
    get type() {
      return accountsText("accounts.type");
    },
    get notes() {
      return accountsText("accounts.notes");
    },
  },
  { date: "date", particulars: "text", type: "text", notes: "text" },
  {
    date: (row: EurOperation) => row.date || null,
    particulars: (row: EurOperation) => row.description || null,
    type: (row: EurOperation) =>
      row.kind === "EUR_SETTLEMENT"
        ? accountsText("accounts.payment")
        : row.kind === "USD_TO_EUR"
          ? accountsText("accounts.conversion")
          : accountsText("accounts.reversal"),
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
  const { t, tNode } = useModuleTranslation(accountsCatalog);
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
    selectedIds,
    selectedPayments,
    setConfirmDelete,
    setReverseId,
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
      <ErrorText role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
        {error.message}
      </ErrorText>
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
          <span>{tNode("accounts.showingOperations", { count: operations.length, count2: data.rows.length })}</span>
          <Button type="button" size="sm" variant="ghost" onClick={headers.clear}>
            {t("accounts.clearColumnFilters")}
          </Button>
        </div>
      )}

      <PhoneFilterRow className="md:hidden print:hidden" aria-label={t("accounts.eurStatementColumn")}>
        {eurStatementColumns.fields.map((field) => headers.render(field, "mobile"))}
      </PhoneFilterRow>

      {!hideBalances && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="fx-agent-eur-summary">
          {(
            [
              [t("accounts.transactions"), String(data.rows.filter((op) => !op.deleted).length)],
              [t("accounts.eurDebit"), format(data.totalEurIn)],
              [t("accounts.eurCredit"), format(data.totalEurOut)],
              [t("accounts.eurClosing"), format(data.closingEur)],
            ] as const
          ).map(([label, amount]) => (
            <Card key={label} className="bg-muted/20">
              <CardContent className="p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="font-mono text-base font-semibold tabular-nums">{amount}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div
        className="rounded-xl border overflow-auto max-h-(--workspace-table-max-height) hidden md:block"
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
              const canReverse = recordChanges.allowed && op.kind === "USD_TO_EUR" && !op.voucherId && !op.deleted;
              function renderOperationDescription() {
                return (
                  <TableCell className={"font-medium text-sm " + (op.deleted ? "line-through" : "")}>
                    {op.description}
                    <p className="text-xs text-muted-foreground">{operationKindLabel(op.kind)}</p>
                    {canReverse && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          setReverseId(op.id);
                        }}
                        data-testid={"fx-agent-eur-reverse-" + op.id}
                      >
                        <RotateCcw className="w-3 h-3 me-1" /> {t("accounts.reverseConversion")}
                      </Button>
                    )}
                  </TableCell>
                );
              }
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
                        aria-label={accountsText("accounts.selectEurPaymentId", { id: op.id })}
                      />
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{op.date}</TableCell>
                  {renderOperationDescription()}
                  {renderExchangeRateDetails({ op })}
                  {!hideBalances && (
                    <TableCell className="text-end font-mono whitespace-nowrap">
                      {Number(op.eurIn) > 0 ? format(op.eurIn) : "—"}
                    </TableCell>
                  )}
                  {!hideBalances && (
                    <TableCell className="text-end font-mono whitespace-nowrap">
                      {Number(op.eurOut) > 0 ? format(op.eurOut) : "—"}
                    </TableCell>
                  )}
                  {!hideBalances && (
                    <TableCell className="text-end font-mono font-semibold whitespace-nowrap">
                      {op.deleted ? "—" : format(op.balance)}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
            {operations.length === 0 && (
              <TableRow>
                <TableCell colSpan={hideBalances ? 4 : 7} className="text-center py-6 text-sm text-muted-foreground">
                  {t("accounts.noEurTransactions")}
                </TableCell>
              </TableRow>
            )}
            <TableRow className="bg-muted/50 font-semibold">
              <TableCell />
              <TableCell colSpan={3}>{t("accounts.closingBalance")}</TableCell>
              {!hideBalances && (
                <>
                  <TableCell className="text-end font-mono">{format(data.totalEurIn)}</TableCell>
                  <TableCell className="text-end font-mono">{format(data.totalEurOut)}</TableCell>
                  <TableCell className="text-end font-mono">{format(data.closingEur)}</TableCell>
                </>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <MobileEurOperations state={statementState} operations={operations} format={format} opening={data.openingEur} />
      <p className="text-xs text-muted-foreground">{t("accounts.nativeEurNot")}</p>

      <FxAgentEurStatementAlertDialogSection
        confirmDelete={confirmDelete}
        deleteMutation={deleteMutation}
        selectedPayments={selectedPayments}
        setConfirmDelete={setConfirmDelete}
      />

      <FxAgentEurStatementDialogSection
        reverseId={reverseId}
        reverseMutation={reverseMutation}
        setReverseId={setReverseId}
      />
    </section>
  );
}

function operationKindLabel(kind: string) {
  return kind === "EUR_SETTLEMENT"
    ? accountsText("accounts.payment")
    : kind === "USD_TO_EUR"
      ? accountsText("accounts.conversion")
      : accountsText("accounts.reversal");
}

function renderExchangeRateDetails({ op }: { op: EurOperation }) {
  return (
    <TableCell className="text-xs text-muted-foreground">
      {op.detail && <div className="max-w-[380px] break-words">{op.detail}</div>}
      <div>
        USD/EUR {Number(op.rateUsdPerEur).toFixed(4)}
        {op.voucherId ? accountsText("accounts.voucherVoucherid", { voucherId: op.voucherId }) : ""}
      </div>
      {op.deleted && (
        <span className="font-semibold">
          <AccountsMessage k="accounts.deletedExcluded" />
        </span>
      )}
    </TableCell>
  );
}
