import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";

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
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const saved = reads
    .map((read) => {
      try {
        if (
          read.expiresAt <= now ||
          new URL(read.label, "https://offline.invalid").pathname !== API.supplierProfitReconciliation.report.path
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
  if (!saved) return <p className="p-6 text-sm text-muted-foreground">{t("saved.supplier.unavailable")}</p>;
  const totals = saved.totals as Row;
  const supplier = saved.supplier as Row;
  const money = (value: unknown) =>
    formatMoney(Number(value ?? 0), { currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <section className="space-y-4 p-4 md:p-6" aria-labelledby="offline-supplier-profit-heading">
      <h2 id="offline-supplier-profit-heading" className="text-xl font-semibold">
        {t("saved.supplier.title")}
      </h2>
      <p className="text-sm text-muted-foreground">
        {tNode("saved.supplier.captured", {
          String: String(supplier?.name ?? "Supplier"),
          String2: formatDateTime(String(saved.capturedAt)),
        })}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">{t("saved.supplier.salesRevenue")}</p>
          <p className="text-lg font-semibold">{money(totals.salesRevenue)}</p>
        </div>
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">{t("saved.supplier.recordedCogs")}</p>
          <p className="text-lg font-semibold">{money(totals.recordedCogs)}</p>
        </div>
        <div className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">{t("saved.supplier.salesReportProfit")}</p>
          <p className="text-lg font-semibold">{money(totals.salesReportProfit)}</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("saved.supplier.supplierScope")}</p>
    </section>
  );
}
