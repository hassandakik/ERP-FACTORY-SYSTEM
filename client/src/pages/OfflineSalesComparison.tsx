import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime, formatMoney } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

type Row = Record<string, unknown>;
type ComparisonItem = {
  name: string;
  group: string;
  values: Map<string, { qty: number; sales: number; profit: number }>;
};
type ComparisonEntry = [key: string, item: ComparisonItem];

export function OfflineSalesComparison({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const saved = reads
    .map((read) => {
      try {
        if (
          read.expiresAt <= now ||
          new URL(read.label, "https://offline.invalid").pathname !== offlineApi.salesComparison
        )
          return null;
        const value = JSON.parse(read.body) as Row;
        return value.basisVersion === "sales-comparison-exact-v1" && value.complete === true ? value : null;
      } catch {
        return null;
      }
    })
    .filter((value): value is Row => value !== null)
    .sort((a, b) => Date.parse(String(b.capturedAt)) - Date.parse(String(a.capturedAt)))[0];
  if (!saved)
    return <p className="p-6 text-sm text-muted-foreground">No exact authorized Sales Comparison was saved.</p>;
  const companies = saved.companies as Row[];
  const rows = saved.rows as Row[];
  const codes = saved.companyCodes as string[];
  const byItem = new Map<string, ComparisonItem>();
  for (const row of rows) {
    const key = String(row.stockItemCode || row.stockItemName);
    const item = byItem.get(key) ?? {
      name: String(row.stockItemName),
      group: String(row.stockGroupName ?? ""),
      values: new Map(),
    };
    item.values.set(String(row.companyCode), {
      qty: Number(row.quantity ?? 0),
      sales: Number(row.totalSales ?? 0),
      profit: Number(row.costProfit ?? 0),
    });
    byItem.set(key, item);
  }
  const money = (value: number) =>
    formatMoney(value, { currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <section className="space-y-4 p-4 md:p-6" aria-labelledby="offline-sales-comparison-heading">
      <h2 id="offline-sales-comparison-heading" className="text-xl font-semibold">
        Sales Comparison — saved read-only report
      </h2>
      <p className="text-sm text-muted-foreground">
        {companies.map((company) => String(company.name)).join(" · ")} · {String(saved.startDate)} to{" "}
        {String(saved.endDate)} · captured {formatDateTime(String(saved.capturedAt))}
      </p>
      <DataTable
        columns={[
          {
            id: "item",
            header: "Item",
            phone: "title",
            cell: ([, item]) => (
              <>
                {item.name}
                <span className="block text-xs text-muted-foreground">{item.group}</span>
              </>
            ),
          },
          ...codes.map((code): DataTableColumn<ComparisonEntry> => ({
            id: code,
            header: `${code} sales / profit`,
            align: "end",
            cell: ([, item]) => {
              const value = item.values.get(code);
              return (
                <>
                  {money(value?.sales ?? 0)} / {money(value?.profit ?? 0)}
                  <span className="block text-xs text-muted-foreground">Qty {value?.qty ?? 0}</span>
                </>
              );
            },
          })),
        ]}
        rows={[...byItem.entries()]}
        rowKey={([key]) => key}
        mobileLayout="cards"
        wrapperClassName="rounded-md border"
      />
      <p className="text-xs text-muted-foreground">
        One exact multi-company capture. Reconnect to refresh access or change companies, dates, or filters.
      </p>
    </section>
  );
}
