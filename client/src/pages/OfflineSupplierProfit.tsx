import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime, formatMoney } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

type Row = Record<string, unknown>;

export function OfflineSupplierProfit({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = reads
    .map((read) => {
      try {
        if (
          read.expiresAt <= now ||
          new URL(read.label, "https://offline.invalid").pathname !== offlineApi.supplierProfitReport
        )
          return null;
        const value = JSON.parse(read.body) as Row;
        return value.basisVersion === "supplier-profit-reconciliation-v1" &&
          value.companyId === companyId &&
          value.complete === true
          ? value
          : null;
      } catch {
        return null;
      }
    })
    .filter((value): value is Row => value !== null)
    .sort((a, b) => Date.parse(String(b.capturedAt)) - Date.parse(String(a.capturedAt)))[0];
  if (!saved)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        No complete authorized Supplier Profit report was saved for this company.
      </p>
    );
  const totals = saved.totals as Row;
  const supplier = saved.supplier as Row;
  const money = (value: unknown) =>
    formatMoney(Number(value ?? 0), { currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <section className="space-y-4 p-4 md:p-6" aria-labelledby="offline-supplier-profit-heading">
      <h2 id="offline-supplier-profit-heading" className="text-xl font-semibold">
        Supplier Profit — saved read-only report
      </h2>
      <p className="text-sm text-muted-foreground">
        {String(supplier?.name ?? "Supplier")} · captured {formatDateTime(String(saved.capturedAt))}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">Sales revenue</p>
          <p className="text-lg font-semibold">{money(totals.salesRevenue)}</p>
        </div>
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">Recorded COGS</p>
          <p className="text-lg font-semibold">{money(totals.recordedCogs)}</p>
        </div>
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">Sales Report profit</p>
          <p className="text-lg font-semibold">{money(totals.salesReportProfit)}</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        One complete supplier, group, date-range, and grouping capture. Captures are never combined.
      </p>
    </section>
  );
}
