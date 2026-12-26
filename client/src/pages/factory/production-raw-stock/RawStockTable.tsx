import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useState, useMemo } from "react";
import { formatNumber } from "@/lib/formatNumber";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { SupplierMixBatchHistoryDialog } from "./SupplierMixBatchHistoryDialog";
import { RawStockTableHeader, type RawStockRow } from "./RawStockTableHeader";
import { RawStockMobileCategoryHeader } from "./RawStockMobileCategoryHeader";
import { RawStockMobileRowSummary } from "./RawStockMobileRowSummary";
import { RawStockMobileRowActions } from "./RawStockMobileRowActions";
import { RawStockDesktopCategoryRow } from "./RawStockDesktopCategoryRow";
import { RawStockDesktopRowActions } from "./RawStockDesktopRowActions";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { rawStockColumns } from "./rawStockColumns";
import { renderTableHeader } from "./rawStockTableHeadings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";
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
      const cat = r.categoryName || factoryRawText("factory-raw.uncategorized");
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(r);
    });
    return groups;
  }, [shownStock]);

  const categories = useMemo(() => Object.keys(groupedStock).sort(), [groupedStock]);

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
              {columnRules.noMatches
                ? t("factory-raw.noSourcesMatchThe")
                : zeroBalanceCount > 0
                  ? t("factory-raw.allSourcesCurrentlyHave")
                  : t("factory-raw.noRawStockAvailable")}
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
          <Table mobileLayout="cards" stickyFirstColumn>
            {renderTableHeader()}
            <TableBody>
              {categories.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                    {columnRules.noMatches
                      ? t("factory-raw.noSourcesMatchThe")
                      : zeroBalanceCount > 0
                        ? t("factory-raw.allSourcesCurrentlyHave")
                        : t("factory-raw.noRawStockAvailable")}
                  </TableCell>
                </TableRow>
              ) : (
                categories.map((cat) => {
                  const rows = groupedStock[cat];
                  const isExpanded = expandedCategories[cat];
                  const catReceived = rows.reduce((s, r) => s + parseFloat(r.receivedKg), 0);
                  const catUsed = rows.reduce((s, r) => s + parseFloat(r.usedKg), 0);
                  const catFree = rows.reduce((s, r) => s + parseFloat(r.freeKg || "0"), 0);
                  const catValue = rows.reduce((s, r) => s + parseFloat(r.valueRemainingUsd), 0);

                  return (
                    <>
                      <RawStockDesktopCategoryRow
                        key={`cat-${cat}`}
                        toggleCategory={toggleCategory}
                        cat={cat}
                        isExpanded={isExpanded}
                        rows={rows}
                        catReceived={catReceived}
                        catUsed={catUsed}
                        catFree={catFree}
                        catValue={catValue}
                      />

                      {isExpanded &&
                        rows.map((row, idx) => (
                          <TableRow
                            key={`${cat}-${idx}`}
                            className="group even:bg-muted/15 transition-colors hover:bg-blue-50/50 dark:hover:bg-blue-400/5"
                            data-testid={`row-raw-stock-${row.supplierId}`}
                          >
                            <TableCell className="ps-12 py-3">
                              <LastOffloadSection openHistory={openHistory} row={row} />
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs text-muted-foreground py-3">
                              {formatNumber(parseFloat(row.receivedKg))}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs text-muted-foreground py-3">
                              {formatNumber(parseFloat(row.usedKg))}
                            </TableCell>
                            <TableCell className="text-end font-mono text-sm py-3 font-medium text-foreground">
                              {formatNumber(parseFloat(row.freeKg || "0"))}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs text-muted-foreground py-3">
                              <div className="flex flex-col items-end">
                                <span>{displayAmount(row.valueRemainingUsd, 0, 2)}</span>
                                <span className="text-[11px] opacity-60">
                                  {/* Rate is the received-weighted purchase cost/kg — it must only
                                  move when new stock is received (offload/ADD adjustment),
                                  never when existing stock is drawn down by a mix batch. Do
                                  NOT derive it from valueRemainingUsd/freeKg — that ratio
                                  shifts with usage and drifted from the true rate. */}
                                  {displayAmount(row.costPerKgUsd || "0", 6)}
                                  /kg
                                </span>
                              </div>
                            </TableCell>
                            <RawStockDesktopRowActions
                              recordChanges={recordChanges}
                              onAdjust={onAdjust}
                              row={row}
                              onDeduct={onDeduct}
                              onAddToBatch={onAddToBatch}
                            />
                          </TableRow>
                        ))}
                    </>
                  );
                })
              )}
            </TableBody>
          </Table>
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

function LastOffloadSection({ openHistory, row }: { openHistory: (row: RawStockRow) => void; row: RawStockRow }) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex flex-col">
      <button
        className="w-fit cursor-pointer text-start text-sm font-semibold text-foreground hover:text-blue-600 hover:underline dark:hover:text-blue-400"
        onClick={(e) => {
          e.stopPropagation();
          openHistory(row);
        }}
        data-testid={`link-supplier-name-${row.supplierId}`}
      >
        {row.supplierName}
      </button>
      <span className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
        {tNode("factory-raw.lastOffload", {
          toLocaleDateString: new Date(row.lastOffloaded).toLocaleDateString(),
        })}
        {row.sourceType === "OPENING_BALANCE" && (
          <span className="inline-flex items-center px-1.5 rounded-sm bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800 font-medium">
            OB
          </span>
        )}
      </span>
    </div>
  );
}
