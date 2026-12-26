// Extracted from ./RawStockTable.tsx
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Button } from "@/components/ui/button";
import { Eye, EyeOff } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export interface RawStockRow {
  supplierName: string;
  supplierId: number | null;
  categoryId: number | null;
  categoryName: string | null;
  sourceType?: string;
  currencyCode?: string;
  receivedKg: string;
  usedKg: string;
  remainingKg: string;
  freeKg?: string;
  costPerKg: string;
  costPerKgUsd?: string;
  valueRemaining: string;
  valueRemainingUsd: string;
  usedValueUsd?: string;
  lastOffloaded: string;
}

export function RawStockTableHeader({
  showZeroBalance,
  categories,
  groupedStock,
  zeroBalanceCount,
  setShowZeroBalance,
}: {
  showZeroBalance: boolean;
  categories: string[];
  groupedStock: Record<string, RawStockRow[]>;
  zeroBalanceCount: number;
  setShowZeroBalance: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
      <p className="text-xs text-muted-foreground">
        {showZeroBalance ? t("factory-raw.showingAllSourcesIncluding") : t("factory-raw.sourcesWithNoFree")}
      </p>
      <RowsExportMenu
        title={t("factory-raw.rawStock3")}
        rows={categories.flatMap((cat) => groupedStock[cat])}
        columns={[
          { header: t("factory-raw.category"), value: (row) => row.categoryName || t("factory-raw.uncategorized") },
          { header: t("factory-raw.sourceSupplier"), value: (row) => row.supplierName },
          { header: t("factory-raw.totalReceivedKg"), value: (row) => parseFloat(row.receivedKg), type: "number" },
          { header: t("factory-raw.totalUsedKg"), value: (row) => parseFloat(row.usedKg), type: "number" },
          { header: t("factory-raw.availableFreeKg"), value: (row) => parseFloat(row.freeKg || "0"), type: "number" },
          { header: t("factory-raw.valueUsd"), value: (row) => parseFloat(row.valueRemainingUsd), type: "number" },
        ]}
        resource="factory.raw_stock"
        className="ms-auto h-9"
      />
      {zeroBalanceCount > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowZeroBalance((visible) => !visible)}
          className="h-9 gap-2 rounded-xl border-slate-300/80 bg-card px-3 text-xs font-semibold shadow-sm transition-colors hover:border-blue-400/60 hover:bg-blue-50/70 dark:border-slate-700 dark:hover:bg-slate-800"
          aria-pressed={showZeroBalance}
          data-testid="button-toggle-zero-balance"
        >
          {showZeroBalance ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {showZeroBalance
            ? t("factory-raw.hide0Balance")
            : t("factory-raw.show0Balance", { zeroBalanceCount: String(zeroBalanceCount) })}
        </Button>
      )}
    </div>
  );
}
