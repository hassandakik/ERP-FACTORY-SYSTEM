import type { DispatchScan } from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchScannerStateHelpers";
import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryLoadingDispatchScannerCardSection.tsx
import { formatNumber } from "@/lib/format";
import { ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useFactoryLoadingDispatchScannerState } from "./useFactoryLoadingDispatchScannerState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryLoadingDispatchScannerCardSectionContent({
  embedded = false,
  allFilteredSelected,
  bulkBusy,
  canCorrect,
  correcting,
  filtered,
  formatDisplayDateTime,
  selectAllFiltered,
  selectedIds,
  setCorrection,
  toggleSelection,
  visibleScans,
}: Pick<
  Pick<
    ReturnType<typeof useFactoryLoadingDispatchScannerState>,
    | "active"
    | "activeSelection"
    | "allFilteredSelected"
    | "bulkBusy"
    | "canCorrect"
    | "corrected"
    | "correcting"
    | "data"
    | "error"
    | "filterText"
    | "filtered"
    | "formatDisplayDateTime"
    | "isError"
    | "isLoading"
    | "pendingCount"
    | "refetch"
    | "removedVisible"
    | "selectAllFiltered"
    | "selectedIds"
    | "setBulkMode"
    | "setCorrection"
    | "setFilterText"
    | "setRemovedVisible"
    | "setSelectedIds"
    | "setVisibleCount"
    | "toggleSelection"
    | "visibleCount"
    | "visibleScans"
  >,
  | "allFilteredSelected"
  | "bulkBusy"
  | "canCorrect"
  | "correcting"
  | "filtered"
  | "formatDisplayDateTime"
  | "selectAllFiltered"
  | "selectedIds"
  | "setCorrection"
  | "toggleSelection"
  | "visibleScans"
> & { embedded?: boolean }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <MobileCardsTable
        className={
          embedded
            ? "w-full min-w-[350px] border-collapse text-start text-xs"
            : "w-full min-w-[600px] border-collapse text-start text-xs"
        }
      >
        <thead className="sticky top-0 bg-muted text-muted-foreground dark:bg-[hsl(var(--factory-hue)_58%_10%)]">
          <tr>
            {canCorrect && (
              <th className="w-10 px-3 py-2">
                <Checkbox
                  checked={allFilteredSelected}
                  disabled={filtered.length === 0 || correcting || bulkBusy}
                  onCheckedChange={(checked) => selectAllFiltered(checked === true)}
                  aria-label={t("factory-loading.selectAllFilteredVerified")}
                />
              </th>
            )}
            <th className="px-3 py-2 font-medium">{t("factory-loading.referenceArticle")}</th>
            {!embedded && <th className="px-3 py-2 font-medium">{t("factory-loading.product")}</th>}
            <th className="px-3 py-2 text-end font-medium">{t("factory-loading.kg3")}</th>
            {!embedded && <th className="px-3 py-2 font-medium">{t("factory-loading.scannedByTime")}</th>}
            <th className="px-3 py-2 text-end font-medium">{t("factory-loading.action")}</th>
          </tr>
        </thead>
        <tbody>
          {visibleScans.map((scan) => (
            <tr
              key={String(scan.id)}
              className="border-t dark:border-slate-700"
              data-testid={"dispatch-scan-" + scan.id}
            >
              {canCorrect && (
                <td className="px-3 py-2">
                  <Checkbox
                    checked={selectedIds.has(String(scan.id))}
                    disabled={correcting || bulkBusy}
                    onCheckedChange={(checked) => toggleSelection(String(scan.id), checked === true)}
                    aria-label={t("factory-loading.selectBale", { baleReference: String(scan.baleReference) })}
                    data-testid={"checkbox-dispatch-scan-" + scan.id}
                  />
                </td>
              )}
              <td className="px-3 py-2">
                <p
                  className="font-mono font-semibold"
                  title={
                    embedded
                      ? [scan.productName, scan.scannedByUsername, formatDisplayDateTime(scan.scannedAt)]
                          .filter(Boolean)
                          .join(" · ")
                      : undefined
                  }
                >
                  {scan.baleReference}
                </p>
                <p className="text-[11px] text-muted-foreground">{scan.articleCode || "—"}</p>
                {embedded && (
                  <p className="break-words font-medium" data-testid={"dispatch-scan-product-" + scan.id}>
                    {scan.productName || "—"}
                  </p>
                )}
                {embedded && !scan.stillInLoading && (
                  <span className="text-[11px] font-semibold text-warning-soft-foreground">
                    {t("factory-loading.removedFromLoadingSince")}
                  </span>
                )}
              </td>
              {!embedded && (
                <td className="px-3 py-2">
                  <p className="max-w-[280px] truncate">{scan.productName || "—"}</p>
                  {!scan.stillInLoading && (
                    <span className="text-[11px] font-semibold text-warning-soft-foreground">
                      {t("factory-loading.removedFromMainLoading")}
                    </span>
                  )}
                </td>
              )}
              <td className="px-3 py-2 text-end font-mono">{formatNumber(Number(scan.weightKg))}</td>
              {!embedded && (
                <td className="px-3 py-2">
                  <p className="font-medium">{scan.scannedByUsername}</p>
                  <p className="text-muted-foreground">{formatDisplayDateTime(scan.scannedAt)}</p>
                </td>
              )}
              <td className="px-3 py-2 text-end">
                {canCorrect ? (
                  <RemoveVerificationAuditHistoryButton setCorrection={setCorrection} scan={scan} />
                ) : (
                  <ShieldCheck className="ms-auto h-4 w-4 text-success-soft-foreground" />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

function RemoveVerificationAuditHistoryButton({
  setCorrection,
  scan,
}: {
  setCorrection: Dispatch<SetStateAction<DispatchScan | null>>;
  scan: DispatchScan;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Button
      size="icon"
      variant="ghost"
      className="h-8 w-8 text-destructive-soft-foreground hover:text-destructive-soft-foreground"
      onClick={() => {
        setCorrection(scan);
      }}
      title={t("factory-loading.removeVerificationAuditHistory")}
      aria-label={t("factory-loading.correctScan", { baleReference: String(scan.baleReference) })}
      data-testid={"button-remove-dispatch-scan-" + scan.id}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}
