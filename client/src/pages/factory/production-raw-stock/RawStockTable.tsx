import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useState, useMemo } from "react";
import { formatNumber } from "@/lib/format";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { SupplierMixBatchHistoryDialog } from "./SupplierMixBatchHistoryDialog";
import { RawStockTableHeader, type RawStockRow } from "./RawStockTableHeader";
import { RawStockMobileCategoryHeader } from "./RawStockMobileCategoryHeader";
import { RawStockMobileRowSummary } from "./RawStockMobileRowSummary";
import { RawStockMobileRowActions } from "./RawStockMobileRowActions";
import { RawStockDesktopTable } from "./RawStockDesktopTable";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { rawStockColumns } from "./rawStockColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
export type { RawStockRow } from "./RawStockTableHeader";

interface RawStockTableProps {
  rawStock: RawStockRow[];
  onAdjust: (row: RawStockRow) => void;
  onDeduct: (row: RawStockRow) => void;
  onAddToBatch: (row: RawStockRow) => void;
}

export function RawStockTable({ rawStock, onAdjust, onDeduct, onAddToBatch }: RawStockTableProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const displayAmount = useDisplayUsdFormatter();
  // View Only / Create Only roles see raw stock without adjust, deduct or batch actions.
  const recordChanges = useExistingRecordChangeAccess();
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({ Uncategorized: true });
  const [historyDialog, setHistoryDialog] = useState<{ supplierId: number; supplierName: string } | null>(null);
  const [showZeroBalance, setShowZeroBalance] = useState(false);

  const zeroBalanceCount = useMemo(
    () => (rawStock || []).filter((row) => parseFloat(row.freeKg || "0") <= 0.001).length,
    [rawStock]
  );
  const visibleStock = useMemo(
    () => (showZeroBalance ? rawStock || [] : (rawStock || []).filter((row) => parseFloat(row.freeKg || "0") > 0.001)),
    [rawStock, showZeroBalance]
  );

  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const columnRules = useToolbarColumnRules(
    visibleStock,
    rawStockColumns,
    `factory-raw-stock:${companyId ?? "none"}`,
    "factory-raw-stock",
    t("factory-raw.rawStock2")
  );
  const shownStock = columnRules.filteredRows;

  const groupedStock = useMemo(() => {
    const groups: Record<string, RawStockRow[]> = {};
    shownStock.forEach((r) => {
      const cat = r.categoryName || t("factory-raw.uncategorized");
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(r);
    });
    return groups;
  }, [shownStock, t]);

  const categories = useMemo(() => Object.keys(groupedStock).sort(), [groupedStock]);

  const emptyText = columnRules.noMatches
    ? t("factory-raw.noSourcesMatchThe")
    : zeroBalanceCount > 0
      ? t("factory-raw.allSourcesCurrentlyHave")
      : t("factory-raw.noRawStockAvailable");

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const openHistory = (row: RawStockRow) => {
    if (row.supplierId) setHistoryDialog({ supplierId: row.supplierId, supplierName: row.supplierName });
  };

  return (
    <>
      <div className="min-w-0 space-y-3">
        <RawStockTableHeader
          showZeroBalance={showZeroBalance}
          categories={categories}
          groupedStock={groupedStock}
          zeroBalanceCount={zeroBalanceCount}
          setShowZeroBalance={setShowZeroBalance}
        />
        {columnRules.controls}

        <div className="space-y-3 md:hidden phone-land:block" data-testid="raw-stock-mobile-list">
          {categories.length === 0 ? (
            <div className="rounded-2xl border border-border/70 bg-card px-4 py-8 text-center text-sm text-muted-foreground shadow-sm">
              {emptyText}
            </div>
          ) : (
            categories.map((cat) => {
              const rows = groupedStock[cat];
              const isExpanded = expandedCategories[cat];
              const catFree = rows.reduce((sum, row) => sum + parseFloat(row.freeKg || "0"), 0);
              const catValue = rows.reduce((sum, row) => sum + parseFloat(row.valueRemainingUsd), 0);

              return (
                <div
                  key={`mobile-cat-${cat}`}
                  className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm"
                >
                  <RawStockMobileCategoryHeader
                    toggleCategory={toggleCategory}
                    cat={cat}
                    isExpanded={isExpanded}
                    rows={rows}
                    catFree={catFree}
                    catValue={catValue}
                  />

                  {isExpanded && (
                    <div className="divide-y">
                      {rows.map((row, idx) => (
                        <div
                          key={`mobile-${cat}-${idx}`}
                          className="space-y-3 bg-card p-3"
                          data-testid={`card-raw-stock-mobile-${row.supplierId}`}
                        >
                          <RawStockMobileRowSummary openHistory={openHistory} row={row} />

                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className="rounded-xl border border-border/40 bg-muted/30 p-2">
                              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                                {t("factory-raw.received")}
                              </div>
                              <div className="mt-0.5 font-mono font-medium">
                                {tNode("factory-raw.kg15", { receivedKg: formatNumber(parseFloat(row.receivedKg)) })}
                              </div>
                            </div>
                            <div className="rounded-xl border border-border/40 bg-muted/30 p-2">
                              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                                {t("factory-raw.used")}
                              </div>
                              <div className="mt-0.5 font-mono font-medium">
                                {tNode("factory-raw.kg16", { usedKg: formatNumber(parseFloat(row.usedKg)) })}
                              </div>
                            </div>
                            <div className="rounded-xl border border-border/40 bg-muted/30 p-2">
                              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                                {t("factory-raw.value")}
                              </div>
                              <div className="mt-0.5 font-mono font-medium">
                                {displayAmount(row.valueRemainingUsd, 0, 2)}
                              </div>
                            </div>
                            <div className="rounded-xl border border-border/40 bg-muted/30 p-2">
                              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                                {t("factory-raw.costKg")}
                              </div>
                              <div className="mt-0.5 font-mono font-medium">
                                {displayAmount(row.costPerKgUsd || "0", 6)}
                              </div>
                            </div>
                          </div>

                          {recordChanges.allowed && (
                            <RawStockMobileRowActions
                              onAdjust={onAdjust}
                              row={row}
                              onDeduct={onDeduct}
                              onAddToBatch={onAddToBatch}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="hidden overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm md:block phone-land:hidden">
          <RawStockDesktopTable
            {...{ categories, groupedStock, expandedCategories, toggleCategory, shownStock, emptyText, openHistory }}
            {...{ recordChanges, onAdjust, onDeduct, onAddToBatch }}
          />
        </div>
      </div>

      {historyDialog && (
        <SupplierMixBatchHistoryDialog
          supplierId={historyDialog.supplierId}
          supplierName={historyDialog.supplierName}
          open={!!historyDialog}
          onClose={() => setHistoryDialog(null)}
        />
      )}
    </>
  );
}
