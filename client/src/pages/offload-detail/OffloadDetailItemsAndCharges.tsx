import { formatQuantity } from "@/lib/format";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./OffloadDetail.tsx
import { offloadItemDisplayName } from "@shared/offloadItemSort";
import { Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ChargeRow } from "./OffloadDetailChargeRow";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { OffloadDetailData } from "@/pages/offload-detail/OffloadDetailChargeRow";
import type { useOffloadDetailData } from "./useOffloadDetailData";
import type { useOffloadDetailTotals } from "./useOffloadDetailTotals";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { OffloadItem } from "./OffloadDetailChargeRow";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { OffloadGrandSummary, OffloadChargeSummaryRows } from "./OffloadSummaryRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog, offloadDetailText } from "@/i18n/catalog/offload-detail";

const offloadItemColumns = defineLoadedTableColumns(
  ["item", "quantity"] as const,
  {
    get item() {
      return offloadDetailText("offload-detail.item");
    },
    get quantity() {
      return offloadDetailText("offload-detail.quantity");
    },
  },
  { item: "text", quantity: "number" },
  {
    item: (row: OffloadItem) => offloadItemDisplayName(row),
    quantity: (row: OffloadItem) => row.quantity || null,
  }
);

export function OffloadDetailItemsAndCharges({
  offload,
  copy,
  sortedItems,
  itemsTotal,
  hasSupplierReturns,
  live,
  displayDuties,
  storedDuties,
  displayOfficeCharges,
  storedOfficeCharges,
  displayTransferCharges,
  storedTransferCharges,
  displayTransportFees,
  storedTransportFees,
  displayAddlCharges,
  displayOffloadTotal,
  navigate,
}: {
  offload: OffloadDetailData;
  copy: ReturnType<typeof useOffloadDetailData>["copy"];
  sortedItems: ReturnType<typeof useOffloadDetailTotals>["sortedItems"];
  itemsTotal: number;
  hasSupplierReturns: boolean;
  live: ReturnType<typeof useOffloadDetailTotals>["live"];
  displayDuties: number;
  storedDuties: number;
  displayOfficeCharges: number;
  storedOfficeCharges: number;
  displayTransferCharges: number;
  storedTransferCharges: number;
  displayTransportFees: number;
  storedTransportFees: number;
  displayAddlCharges: number;
  displayOffloadTotal: number;
  navigate: ReturnType<typeof useOffloadDetailData>["navigate"];
}) {
  const { t, tNode } = useModuleTranslation(offloadDetailCatalog);
  const formatAmount = useCompactDisplayUsdFormatter();
  const itemHeaders = useLoadedTableColumnMenus(
    sortedItems,
    offloadItemColumns,
    `offload-detail:${offload.companyId}:${offload.id}`,
    "offload-detail-items"
  );
  return (
    <>
      {offload.items.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-2 text-muted-foreground uppercase tracking-wide">
            {uiLabel("stockItems")}
          </p>
          {itemHeaders.active && (
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                {tNode("offload-detail.showingPostedItems", {
                  count: itemHeaders.filteredRows.length,
                  count2: sortedItems.length,
                })}
              </span>
              <button type="button" className="underline" onClick={itemHeaders.clear}>
                {uiLabel("clearColumnFilters")}
              </button>
            </div>
          )}
          <div className="mb-2 flex flex-wrap gap-1 sm:hidden" aria-label={t("offload-detail.offloadItemColumn")}>
            {offloadItemColumns.fields.map((field) => itemHeaders.render(field, "mobile"))}
          </div>
          <div className="border rounded-md overflow-x-auto">
            <MobileCardsTable className="w-full text-sm">
              <thead className="sticky top-0 z-30 bg-muted">
                <tr className="border-b bg-muted/40">
                  <th className="text-start p-3 font-medium">
                    <span className="sm:hidden">{uiLabel("item")}</span>
                    <span className="hidden sm:inline">{itemHeaders.render("item", "desktop")}</span>
                  </th>
                  <th className="text-end p-3 font-medium">
                    <span className="sm:hidden">{copy.offloaded}</span>
                    <span className="hidden sm:inline">{itemHeaders.render("quantity", "desktop")}</span>
                  </th>
                  <th className="text-end p-3 font-medium">{uiLabel("rate")}</th>
                  <th className="text-end p-3 font-medium">{copy.originalLanded}</th>
                </tr>
              </thead>
              <tbody>
                {itemHeaders.filteredRows.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="p-3">{offloadItemDisplayName(item)}</td>
                    <td className="p-3 text-end font-mono">{formatQuantity(Number(item.quantity))}</td>
                    <td className="p-3 text-end font-mono">{formatAmount(Number(item.rate))}</td>
                    <td className="p-3 text-end font-mono">{formatAmount(Number(item.totalValue))}</td>
                  </tr>
                ))}
                {itemHeaders.filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-sm text-muted-foreground">
                      {uiLabel("noPostedItems")}
                    </td>
                  </tr>
                )}
                <tr className="border-t-2 bg-muted/20 font-medium">
                  <td className="p-3">{uiLabel("total")}</td>
                  <td className="p-3 text-end font-mono">
                    {formatQuantity(offload.items.reduce((s, i) => s + Number(i.quantity), 0))}
                  </td>
                  <td></td>
                  <td className="p-3 text-end font-mono">{formatAmount(itemsTotal)}</td>
                </tr>
              </tbody>
            </MobileCardsTable>
          </div>

          {hasSupplierReturns && (
            <p className="text-xs text-warning-soft-foreground mt-2">{copy.offloadReturnNotice}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm mt-3">
            <div>
              <p className="text-muted-foreground">{uiLabel("totalBales")}</p>
              <p className="font-medium font-mono">
                {tNode("offload-detail.net", {
                  netTotalBales: formatQuantity(Number(offload.netTotalBales ?? offload.totalBales)),
                  totalBales: formatQuantity(Number(offload.totalBales)),
                  offloadedUnit: copy.offloadedUnit,
                })}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Unified Import Charges — all PO freight + landing charges in one table */}
      <div>
        <LandingChargesLiveSection live={live} />
        <div className="border rounded-md overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="text-start p-3 font-medium">{uiLabel("charge")}</th>
                <th className="text-end p-3 font-medium w-36">{uiLabel("amount")}</th>
              </tr>
            </thead>
            <tbody>
              {/* ── Landing / Local Charges ── */}
              <LandingChargesHeading />
              {[
                {
                  label: t("offload-detail.duties"),
                  display: displayDuties,
                  original: storedDuties,
                  live: live?.duties,
                },
                {
                  label: t("offload-detail.officeCharges"),
                  display: displayOfficeCharges,
                  original: storedOfficeCharges,
                  live: live?.officeCharges,
                },
                {
                  label: t("offload-detail.transferCharges"),
                  display: displayTransferCharges,
                  original: storedTransferCharges,
                  live: live?.transferCharges,
                },
                {
                  label: t("offload-detail.transportFees"),
                  display: displayTransportFees,
                  original: storedTransportFees,
                  live: live?.transportFees,
                },
              ]
                .filter((charge) => charge.display > 0 || charge.original > 0)
                .map((charge) => (
                  <ChargeRow
                    key={charge.label}
                    label={charge.label}
                    original={charge.original}
                    live={live?.hasVouchers ? charge.live : undefined}
                    indent
                  />
                ))}
              {offload.additionalCharges
                .filter((c) => Number(c.amount) !== 0)
                .map((c) => (
                  <tr key={c.id} className="border-b">
                    <td className="p-3 ps-5">{c.chargeType}</td>
                    <td className="p-3 text-end font-mono">{formatAmount(Number(c.amount))}</td>
                  </tr>
                ))}
              {live?.localRows?.map((row) => (
                <ChargeRow key={row.id} label={row.chargeType} original={Number(row.amount)} indent />
              ))}
              {displayAddlCharges > 0 && !live?.localRows && (
                <tr className="border-b">
                  <td className="p-3 ps-5 flex items-center gap-1">
                    {t("offload-detail.additionalCharges")}
                    {live?.hasVouchers && (
                      <Badge variant="outline" className="text-[11px] px-1 py-0 gap-0.5">
                        <Zap className="w-2.5 h-2.5" />
                        {t("offload-detail.live")}
                      </Badge>
                    )}
                  </td>
                  <td className="p-3 text-end font-mono">{formatAmount(displayAddlCharges)}</td>
                </tr>
              )}
              <OffloadChargeSummaryRows {...{ offload, displayOffloadTotal, formatAmount }} />
            </tbody>
          </MobileCardsTable>
        </div>
      </div>

      <OffloadGrandSummary {...{ offload, copy, itemsTotal, navigate }} />
    </>
  );
}

function LandingChargesHeading() {
  return (
    <tr className="bg-muted/20">
      <td colSpan={2} className="px-3 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        {uiLabel("landingCharges")}
      </td>
    </tr>
  );
}

function LandingChargesLiveSection({ live }: { live: ReturnType<typeof useOffloadDetailTotals>["live"] }) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  return (
    <div className="flex items-center gap-2 mb-2">
      <p className="text-sm font-medium text-muted-foreground uppercase tracking-wide">{uiLabel("importCharges")}</p>
      {live?.hasVouchers && (
        <Badge variant="outline" className="text-xs gap-1">
          <Zap className="w-3 h-3" />
          {t("offload-detail.landingChargesLive")}
        </Badge>
      )}
    </div>
  );
}
