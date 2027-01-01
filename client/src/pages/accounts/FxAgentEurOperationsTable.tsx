// Desktop table of ./FxAgentEurStatement.tsx; phones use MobileEurOperations.
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { EurOperation, EurStatement } from "./fxEurStatementUrlTypes";
import type { useFxAgentEurStatementModel } from "./useFxAgentEurStatementModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog, AccountsMessage, accountsText } from "@/i18n/catalog/accounts";

type StatementState = ReturnType<typeof useFxAgentEurStatementModel>;
/** The opening balance, each operation (or a note that there are none) and the closing balance. */
type EurLine = { kind: "opening" | "empty" | "closing" } | { kind: "operation"; op: EurOperation };

const isOperation = (line: EurLine) => line.kind === "operation";
const isBalanceRow = (line: EurLine) => line.kind === "opening" || line.kind === "closing";

function rowProps(line: EurLine) {
  if (line.kind === "operation")
    return {
      className: line.op.deleted ? "opacity-55" : undefined,
      "data-testid": "fx-agent-eur-operation-" + line.op.id,
    };
  if (line.kind === "opening") return { className: "bg-accent/20", "data-testid": "fx-agent-eur-opening" };
  return { className: line.kind === "closing" ? "bg-muted/50 font-semibold" : undefined };
}

type RenderHeader = (
  field: "date" | "particulars" | "type" | "notes",
  surface: "desktop" | "mobile"
) => React.ReactNode;
type Translate = typeof accountsText;

/** Date, what happened and the notes; the balance rows put their name across all three. */
function describingColumns(
  t: Translate,
  renderHeader: RenderHeader,
  reverseOf: (op: EurOperation) => (() => void) | undefined
): DataTableColumn<EurLine>[] {
  return [
    {
      id: "date",
      header: t("accounts.date"),
      headerMenu: renderHeader("date", "desktop"),
      headerClassName: "text-xs uppercase",
      width: "110px",
      colSpan: (line) => (line.kind === "empty" ? 0 : 1),
      cellProps: (line) => (isBalanceRow(line) ? { colSpan: 3 } : {}),
      className: (line) => (isOperation(line) ? "whitespace-nowrap font-mono text-xs" : "font-semibold text-sm"),
      cell: (line) => {
        if (line.kind === "operation") return line.op.date;
        return line.kind === "opening" ? t("accounts.openingBalance") : t("accounts.closingBalance");
      },
    },
    {
      id: "particulars",
      header: t("accounts.particulars"),
      headerMenu: (
        <div className="flex items-center gap-1">
          {renderHeader("particulars", "desktop")}
          {renderHeader("type", "desktop")}
        </div>
      ),
      headerClassName: "text-xs uppercase",
      colSpan: (line) => (!isOperation(line) ? 0 : 1),
      className: (line) => `font-medium text-sm ${line.kind === "operation" && line.op.deleted ? "line-through" : ""}`,
      cell: (line) => line.kind === "operation" && <OperationDescription op={line.op} onReverse={reverseOf(line.op)} />,
    },
    {
      id: "notes",
      header: t("accounts.notes"),
      headerMenu: renderHeader("notes", "desktop"),
      headerClassName: "text-xs uppercase",
      colSpan: (line) => (!isOperation(line) ? 0 : 1),
      className: "text-xs text-muted-foreground",
      cell: (line) => line.kind === "operation" && <ExchangeRateDetails op={line.op} />,
    },
  ];
}

function amountColumn(
  format: (amount: string) => string,
  id: string,
  header: string,
  totals: { opening?: string; closing: string },
  amountOf: (op: EurOperation) => string | null
): DataTableColumn<EurLine> {
  return {
    id,
    header,
    align: "end",
    headerClassName: "text-xs uppercase",
    colSpan: (line) => (line.kind === "empty" ? 0 : 1),
    className: (line) =>
      `font-mono whitespace-nowrap ${id === "balance" || line.kind === "closing" ? "font-semibold" : ""}`,
    cell: (line) => {
      if (line.kind === "operation") return amountOf(line.op) === null ? "—" : format(amountOf(line.op) ?? "0");
      if (line.kind === "closing") return format(totals.closing);
      return totals.opening === undefined ? "" : format(totals.opening);
    },
  };
}

function amountColumns(t: Translate, data: EurStatement, format: (amount: string) => string) {
  return [
    amountColumn(format, "debit", t("accounts.debit"), { closing: data.totalEurIn }, (op) =>
      Number(op.eurIn) > 0 ? op.eurIn : null
    ),
    amountColumn(format, "credit", t("accounts.credit"), { closing: data.totalEurOut }, (op) =>
      Number(op.eurOut) > 0 ? op.eurOut : null
    ),
    amountColumn(
      format,
      "balance",
      t("accounts.balance"),
      { opening: data.openingEur, closing: data.closingEur },
      (op) => (op.deleted ? null : op.balance)
    ),
  ];
}

export function FxAgentEurOperationsTable({
  state: { recordChanges, hideBalances, selectedIds, setSelectedIds, toggle, setReverseId },
  data,
  operations,
  selectable,
  format,
  renderHeader,
}: {
  state: StatementState;
  data: EurStatement;
  operations: EurOperation[];
  /** The operations on screen that may be deleted. */
  selectable: EurOperation[];
  format: (amount: string) => string;
  renderHeader: RenderHeader;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  const selectableIds = new Set(selectable.map((op) => op.id));
  const allSelected = selectable.length > 0 && selectable.every((op) => selectedIds.has(op.id));
  const lines: EurLine[] = [
    { kind: "opening" },
    ...operations.map((op) => ({ kind: "operation" as const, op })),
    ...(operations.length === 0 ? [{ kind: "empty" as const }] : []),
    { kind: "closing" },
  ];
  return (
    <DataTable
      rows={lines}
      rowKey={(line) => (line.kind === "operation" ? line.op.id : line.kind)}
      rowProps={rowProps}
      mobileLayout="scroll"
      columns={[
        {
          id: "select",
          header: recordChanges.allowed ? (
            <Checkbox
              aria-label={t("accounts.selectAllEurPayments")}
              checked={allSelected}
              disabled={selectable.length === 0}
              onCheckedChange={() => setSelectedIds(allSelected ? new Set() : new Set(selectableIds))}
              data-testid="fx-agent-eur-select-all"
            />
          ) : (
            ""
          ),
          label: t("accounts.selectLabel"),
          width: "40px",
          cellProps: (line) =>
            line.kind === "empty"
              ? { colSpan: hideBalances ? 4 : 7, className: "text-center py-6 text-sm text-muted-foreground" }
              : {},
          cell: (line) => {
            if (line.kind === "empty") return t("accounts.noEurTransactions");
            if (line.kind !== "operation" || !selectableIds.has(line.op.id)) return "";
            const { id } = line.op;
            return (
              <Checkbox
                checked={selectedIds.has(id)}
                onCheckedChange={() => toggle(id)}
                aria-label={accountsText("accounts.selectEurPaymentId", { id })}
              />
            );
          },
        },
        ...describingColumns(t, renderHeader, (op) =>
          recordChanges.allowed && op.kind === "USD_TO_EUR" && !op.voucherId ? () => setReverseId(op.id) : undefined
        ),
        ...(hideBalances ? [] : amountColumns(t, data, format)),
      ]}
    />
  );
}

function OperationDescription({
  op,
  onReverse,
}: {
  op: EurOperation;
  /** Missing when this operation may not be reversed. */
  onReverse?: () => void;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <>
      {op.description}
      <p className="text-xs text-muted-foreground">{operationKindLabel(op.kind)}</p>
      {onReverse && !op.deleted && (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={onReverse}
          data-testid={"fx-agent-eur-reverse-" + op.id}
        >
          <RotateCcw className="w-3 h-3 me-1" /> {t("accounts.reverseConversion")}
        </Button>
      )}
    </>
  );
}

function operationKindLabel(kind: string) {
  return kind === "EUR_SETTLEMENT"
    ? accountsText("accounts.payment")
    : kind === "USD_TO_EUR"
      ? accountsText("accounts.conversion")
      : accountsText("accounts.reversal");
}

function ExchangeRateDetails({ op }: { op: EurOperation }) {
  return (
    <>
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
    </>
  );
}
