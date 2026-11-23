// Extracted from ./RawStockTable.tsx
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Button } from "@/components/ui/button";
import { Eye, EyeOff } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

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

export function RawStockTableSection1({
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
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
      <p className="text-xs text-muted-foreground">
        {showZeroBalance
          ? "Showing all sources, including empty balances."
          : "Sources with no free balance are hidden."}
      </p>
      <RowsExportMenu
        title="Raw Stock"
        rows={categories.flatMap((cat) => groupedStock[cat])}
        columns={[
          { header: "Category", value: (row) => row.categoryName || "Uncategorized" },
          { header: "Source / Supplier", value: (row) => row.supplierName },
          { header: "Total Received (kg)", value: (row) => parseFloat(row.receivedKg), type: "number" },
          { header: "Total Used (kg)", value: (row) => parseFloat(row.usedKg), type: "number" },
          { header: "Available (Free) (kg)", value: (row) => parseFloat(row.freeKg || "0"), type: "number" },
          { header: "Value (USD)", value: (row) => parseFloat(row.valueRemainingUsd), type: "number" },
        ]}
        resource="factory.raw_stock"
        className="ml-auto h-9"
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
          {showZeroBalance ? "Hide 0 Balance" : `Show 0 Balance (${zeroBalanceCount})`}
        </Button>
      )}
    </div>
  );
}
