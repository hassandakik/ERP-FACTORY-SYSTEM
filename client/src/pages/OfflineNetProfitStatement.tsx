import { isSnapshotRow } from "@/lib/offline/offlineSnapshotFields";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatMoney } from "@/lib/format";

type Row = Record<string, unknown>;
type Statement = {
  companyId: number;
  currency: "USD";
  startDate: string | null;
  endDate: string | null;
  capturedAt: string;
  leftPane: Row;
  rightPane: Row;
};

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** The saved canonical USD statement for this company, or null when the read is not one. */
function parseStatement(read: SavedStockQueryRead, companyId: number): Statement | null {
  try {
    const url = new URL(read.label, "https://offline.invalid");
    if (url.pathname !== API.reports.netProfitStatement.path) return null;
    const value: unknown = JSON.parse(read.body);
    return isSnapshotRow(value) ? statementForCompany(value, companyId) : null;
  } catch {
    return null;
  }
}

export function OfflineNetProfitStatement({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = reads
    .filter((read) => read.expiresAt > now)
    .map((read) => parseStatement(read, companyId))
    .filter((value): value is Statement => value !== null)
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))[0];

  if (!saved)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        No authorized Net Profit statement was saved for this company.
      </p>
    );
  const left = saved.leftPane;
  const right = saved.rightPane;
  const opening = number((left.openingStock as Row)?.value);
  const purchases = number((left.purchaseAccounts as Row)?.total);
  const directExpenses = number((left.directExpenses as Row)?.total);
  const indirectExpenses = number((left.indirectExpenses as Row)?.total);
  const sales = number((right.salesAccounts as Row)?.total);
  const directIncomes = number((right.directIncomes as Row)?.total);
  const indirectIncomes = number((right.indirectIncomes as Row)?.total);
  const closing = number((right.closingStock as Row)?.value);
  const profit =
    sales + directIncomes + indirectIncomes + closing - opening - purchases - directExpenses - indirectExpenses;
  const money = (value: number) =>
    formatMoney(value, { currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <section className="space-y-4 p-4 md:p-6" aria-labelledby="offline-net-profit-heading">
      <h2 id="offline-net-profit-heading" className="text-xl font-semibold">
        Net Profit — saved read-only statement
      </h2>
      <p className="text-sm text-muted-foreground">
        Period {saved.startDate ?? "all time"} to {saved.endDate ?? "current"} · captured{" "}
        {formatDateTime(saved.capturedAt)}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">Income</p>
          <p className="text-lg font-semibold">{money(sales + directIncomes + indirectIncomes + closing)}</p>
        </div>
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">Expenses</p>
          <p className="text-lg font-semibold">{money(opening + purchases + directExpenses + indirectExpenses)}</p>
        </div>
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">Net Profit</p>
          <p className="text-lg font-semibold">{money(profit)}</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        This is one complete saved calculation. It is not combined with any other capture.
      </p>
    </section>
  );
}

function statementForCompany(value: Row, companyId: number): Statement | null {
  if (
    value.basisVersion !== "net-profit-statement-canonical-v1" ||
    value.companyId !== companyId ||
    value.currency !== "USD" ||
    typeof value.capturedAt !== "string"
  )
    return null;
  const { leftPane, rightPane, startDate, endDate } = value;
  if (!isSnapshotRow(leftPane) || !isSnapshotRow(rightPane)) return null;
  if (!isOptionalDate(startDate) || !isOptionalDate(endDate)) return null;
  return {
    companyId,
    currency: value.currency,
    capturedAt: value.capturedAt,
    leftPane,
    rightPane,
    startDate: dateOrNull(startDate),
    endDate: dateOrNull(endDate),
  };
}

function isOptionalDate(value: unknown): value is string | null | undefined {
  return value == null || typeof value === "string";
}

function dateOrNull(value: string | null | undefined) {
  return value ?? null;
}
