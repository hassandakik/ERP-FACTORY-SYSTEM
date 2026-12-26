// Extracted from ./RawStockTable.tsx
import { formatNumber } from "@/lib/formatNumber";
import { type RawStockRow } from "./RawStockTableHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockMobileRowSummary({
  openHistory,
  row,
}: {
  openHistory: (row: RawStockRow) => void;
  row: RawStockRow;
}) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <button
          type="button"
          className="max-w-full truncate text-start text-sm font-semibold text-foreground hover:text-primary hover:underline"
          onClick={() => openHistory(row)}
          data-testid={`link-mobile-supplier-name-${row.supplierId}`}
        >
          {row.supplierName}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span>
            {tNode("factory-raw.lastOffload", { toLocaleDateString: new Date(row.lastOffloaded).toLocaleDateString() })}
          </span>
          {row.sourceType === "OPENING_BALANCE" && (
            <span className="inline-flex items-center rounded-sm border border-blue-100 bg-blue-50 px-1.5 font-medium text-blue-600 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-400">
              OB
            </span>
          )}
        </div>
      </div>
      <div className="shrink-0 text-end">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("factory-raw.available")}</div>
        <div className="font-mono text-base font-bold text-foreground">
          {tNode("factory-raw.kg14", { freeKg: formatNumber(parseFloat(row.freeKg || "0")) })}
        </div>
      </div>
    </div>
  );
}
