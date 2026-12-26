import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Row = Record<string, unknown>;
type ComparisonItem = {
  name: string;
  group: string;
  values: Map<string, { qty: number; sales: number; profit: number }>;
};

export function OfflineSalesComparison({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const saved = savedComparison(reads, now);
  if (!saved) return <p className="p-6 text-sm text-muted-foreground">{t("saved.compare.unavailable")}</p>;
  const companies = saved.companies as Row[];
  const rows = saved.rows as Row[];
  const codes = saved.companyCodes as string[];
  const byItem = groupComparisonRows(rows);
  const money = (value: number) =>
    formatMoney(value, { currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <section className="space-y-4 p-4 md:p-6" aria-labelledby="offline-sales-comparison-heading">
      <h2 id="offline-sales-comparison-heading" className="text-xl font-semibold">
        {t("saved.compare.title")}
      </h2>
      <p className="text-sm text-muted-foreground">
        {companies.map((company) => String(company.name)).join(" · ")}{" "}
        {tNode("saved.compare.toCaptured", {
          String: String(saved.startDate),
          String2: String(saved.endDate),
          String3: formatDateTime(String(saved.capturedAt)),
        })}
      </p>
      <div className="overflow-auto rounded-md border">
        <ErpListTable
          pageKey="offline-sales-comparison"
          scrollLabel={mt("offline-workspace.salesComparison")}
          mobileLayout="scroll"
          className="w-full text-sm"
        >
          <TableHeader>
            <TableRow>
              <TableHead className="p-2 text-start">{t("saved.compare.item")}</TableHead>
              {codes.map((code) => (
                <TableHead key={code} className="p-2 text-end">
                  {tNode("saved.compare.salesProfit", { code })}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...byItem.entries()].map(([key, item]) => (
              <TableRow key={key} className="border-t">
                <TableCell className="p-2">
                  {item.name}
                  <span className="block text-xs text-muted-foreground">{item.group}</span>
                </TableCell>
                {codes.map((code) => {
                  const value = item.values.get(code);
                  return (
                    <TableCell key={code} className="p-2 text-end">
                      {money(value?.sales ?? 0)} / {money(value?.profit ?? 0)}
                      <span className="block text-xs text-muted-foreground">
                        {tNode("saved.compare.qty", { qty: value?.qty ?? 0 })}
                      </span>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </ErpListTable>
      </div>
      <p className="text-xs text-muted-foreground">{t("saved.compare.companyScope")}</p>
    </section>
  );
}

function savedComparison(reads: readonly SavedStockQueryRead[], now: number) {
  return reads
    .map((read) => {
      try {
        if (
          read.expiresAt <= now ||
          new URL(read.label, "https://offline.invalid").pathname !== API.dashboard.salesReportComparison.path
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
}

function groupComparisonRows(rows: Row[]) {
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
  return byItem;
}
