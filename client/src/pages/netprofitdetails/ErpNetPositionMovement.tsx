import { Button } from "@/components/ui/button";
import type { NetProfitData } from "../NetProfitDetailsTypes";
import { useErpNetPositionSalesProfit } from "./ErpNetPositionSalesProfit";
import { buildNetPositionEvidence } from "./netPositionEvidence";

type Props = {
  companyId: number;
  data: NetProfitData;
  fromDate?: string;
  toDate?: string;
  formatAmount: (value: number) => string;
  onToday: () => void;
};

export function ErpNetPositionMovement(props: Props) {
  if (!props.fromDate) {
    return (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">This is a balance. Choose a date range to see what changed.</p>
        <Button type="button" variant="outline" size="sm" onClick={props.onToday}>
          Show today’s movement
        </Button>
      </div>
    );
  }
  return <DatedMovement {...props} />;
}

function DatedMovement({ companyId, data, fromDate, toDate, formatAmount }: Props) {
  const sales = useErpNetPositionSalesProfit({ companyId, fromDate, toDate });
  const movement = buildNetPositionEvidence(data, sales.isError ? undefined : sales.data?.totals).movement;
  const signed = (value: number) => `${value > 0 ? "+" : ""}${formatAmount(value)}`;
  const rows = movement
    ? ([
        ["Cost Profit", movement.costProfit],
        ["Less posted expenses", movement.expenses],
        ["Profit after posted expenses", movement.afterExpenses],
        ["Stock In Hand change beyond sales cost", movement.stockBeyondSales],
        ["Stock On The Way change", movement.stockOtwChange],
        ["Remaining change not attributed above", movement.remainingMovement],
        ["Net Position change", movement.change],
      ] as const)
    : [];
  const accounts = [
    ...(data.forUs?.accounts ?? []).map((row) => ({ ...row, side: "What We Have", effect: row.value })),
    ...(data.onUs?.accounts ?? []).map((row) => ({ ...row, side: "What We Owe", effect: -row.value })),
  ].filter((row) => Number.isFinite(row.effect) && row.effect !== 0);
  const expenses = (data.expenses?.accounts ?? []).filter((row) => Number.isFinite(row.value) && row.value !== 0);
  return (
    <section className="mt-3 space-y-2" data-testid="erp-net-position-movement">
      <h4 className="text-sm font-semibold">
        What changed · {fromDate}
        {toDate && toDate !== fromDate ? ` to ${toDate}` : ""}
      </h4>
      {movement ? (
        <>
          <p className="text-xs text-muted-foreground">
            Opening {formatAmount(movement.opening)} → Closing {formatAmount(movement.closing)}
          </p>
          <dl className="divide-y text-sm">
            {rows.map(([label, value], index) => (
              <div
                key={label}
                className={`flex justify-between gap-3 py-1.5 ${index === 2 || index === 6 ? "font-semibold" : ""}`}
              >
                <dt>{label}</dt>
                <dd className="shrink-0 font-mono tabular-nums">{signed(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            Stock In Hand moved {signed(movement.stockInHandChange)}. Sales cost is already in Cost Profit, so only the
            difference is added above. The remaining change is a reconciliation difference, not a voucher.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground" role="status">
          {sales.isPending
            ? "Loading Sales Report totals…"
            : "The profit breakdown couldn’t be verified for this period. The account changes below are from the Net Position report."}
        </p>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium">Which accounts moved</summary>
        {accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No reported account movements.</p>
        ) : (
          <dl className="divide-y text-sm">
            {accounts.map((row, index) => (
              <div key={`${row.side}:${row.id ?? row.code}:${index}`} className="flex justify-between gap-3 py-1.5">
                <dt>
                  {row.name} <span className="text-xs text-muted-foreground">({row.side})</span>
                </dt>
                <dd className="shrink-0 font-mono tabular-nums">{signed(row.effect)}</dd>
              </div>
            ))}
          </dl>
        )}
      </details>
      {expenses.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Posted expenses by account</summary>
          <dl className="divide-y text-sm">
            {expenses.map((row, index) => (
              <div key={`${row.id ?? row.code}:${index}`} className="flex justify-between gap-3 py-1.5">
                <dt>{row.name}</dt>
                <dd className="shrink-0 font-mono tabular-nums">{signed(-row.value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}
