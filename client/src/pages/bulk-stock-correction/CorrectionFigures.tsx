import { Check, Clock, FileText, TrendingDown } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { formatQuantity } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";
import type { CorrectionPreview } from "./StockCorrectionHeadings";

/** How many rows were loaded, how many original vouchers were found, and what would be removed. */
export function CorrectionFigures({
  rows,
  preview,
  total,
}: {
  rows: number;
  preview: readonly CorrectionPreview[];
  total: number;
}) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  const checked = preview.length > 0;
  const found = preview.filter((row) => row.match).length;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="correction-figures">
      <StatCard filled icon={FileText} title={t("bulk-stock-correction.rowsLoaded")} value={rows} />
      <StatCard
        filled
        tone="success"
        icon={Check}
        title={t("bulk-stock-correction.found")}
        value={checked ? found : "—"}
        hint={checked ? t("bulk-stock-correction.readyToApply") : t("bulk-stock-correction.notPreviewed")}
      />
      <StatCard
        filled
        tone="warning"
        icon={Clock}
        title={t("bulk-stock-correction.notFound")}
        value={checked ? preview.length - found : "—"}
        hint={checked && found < preview.length ? t("bulk-stock-correction.needsChecking") : undefined}
      />
      <StatCard
        filled
        tone="destructive"
        icon={TrendingDown}
        title={t("bulk-stock-correction.balesToRemove")}
        value={formatQuantity(total)}
      />
    </div>
  );
}
