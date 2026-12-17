import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime, formatMoney } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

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

const text = (value: unknown) => (typeof value === "string" ? value : null);

/** Builds the statement from a saved body whose identity and panes were checked. */
function toStatement(value: Row, companyId: number): Statement {
  return {
    companyId,
    currency: "USD",
    startDate: text(value.startDate),
    endDate: text(value.endDate),
    capturedAt: String(value.capturedAt),
    leftPane: value.leftPane as Row,
    rightPane: value.rightPane as Row,
  };
}

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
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
    .map((read) => {
      try {
        const url = new URL(read.label, "https://offline.invalid");
        if (url.pathname !== offlineApi.netProfitStatement) return null;
        const value = JSON.parse(read.body) as Row;
        if (
          value.basisVersion !== "net-profit-statement-canonical-v1" ||
          value.companyId !== companyId ||
          value.currency !== "USD" ||
          typeof value.capturedAt !== "string" ||
          !value.leftPane ||
          !value.rightPane
        )
          return null;
        return toStatement(value, companyId);
      } catch {
        return null;
      }
    })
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
