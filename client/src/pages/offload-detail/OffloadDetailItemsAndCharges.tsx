import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./OffloadDetail.tsx
import { offloadItemDisplayName } from "@shared/offloadItemSort";
import { ExternalLink, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChargeRow, formatNumber } from "./OffloadDetailChargeRow";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { OffloadDetailData } from "@/pages/offload-detail/OffloadDetailChargeRow";
import type { useOffloadDetailData } from "./useOffloadDetailData";
import type { useOffloadDetailTotals } from "./useOffloadDetailTotals";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { OffloadItem } from "./OffloadDetailChargeRow";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

const offloadItemColumns = defineLoadedTableColumns(
  ["item", "quantity"] as const,
  { item: "Item", quantity: "Quantity" },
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
                Showing {itemHeaders.filteredRows.length} of {sortedItems.length} posted items. Offload quantities and
                financial totals remain the full posted receipt.
              </span>
              <button type="button" className="underline" onClick={itemHeaders.clear}>
                {uiLabel("clearColumnFilters")}
              </button>
            </div>
          )}
          <div className="mb-2 flex flex-wrap gap-1 sm:hidden" aria-label="Offload item column filters">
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
                    <td className="p-3 text-end font-mono">{formatNumber(Number(item.quantity))}</td>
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
                    {formatNumber(offload.items.reduce((s, i) => s + Number(i.quantity), 0))}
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
                {formatNumber(Number(offload.netTotalBales ?? offload.totalBales))} net /{" "}
                {formatNumber(Number(offload.totalBales))} {copy.offloadedUnit}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Unified Import Charges — all PO freight + landing charges in one table */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <p className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            {uiLabel("importCharges")}
          </p>
          {live?.hasVouchers && (
            <Badge variant="outline" className="text-xs gap-1">
              <Zap className="w-3 h-3" />
              Landing charges from live vouchers
            </Badge>
          )}
        </div>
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
              <tr className="bg-muted/20">
                <td
                  colSpan={2}
                  className="px-3 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                >
                  {uiLabel("landingCharges")}
                </td>
              </tr>
              {(displayDuties > 0 || storedDuties > 0) && (
                <ChargeRow
                  label="Duties"
                  original={storedDuties}
                  live={live?.hasVouchers ? live.duties : undefined}
                  indent
                />
              )}
              {(displayOfficeCharges > 0 || storedOfficeCharges > 0) && (
                <ChargeRow
                  label="Office Charges"
                  original={storedOfficeCharges}
                  live={live?.hasVouchers ? live.officeCharges : undefined}
                  indent
                />
              )}
              {(displayTransferCharges > 0 || storedTransferCharges > 0) && (
                <ChargeRow
                  label="Transfer Charges"
                  original={storedTransferCharges}
                  live={live?.hasVouchers ? live.transferCharges : undefined}
                  indent
                />
              )}
              {(displayTransportFees > 0 || storedTransportFees > 0) && (
                <ChargeRow
                  label="Transport Fees"
                  original={storedTransportFees}
                  live={live?.hasVouchers ? live.transportFees : undefined}
                  indent
                />
              )}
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
                    Additional Charges
                    {live?.hasVouchers && (
                      <Badge variant="outline" className="text-[11px] px-1 py-0 gap-0.5">
                        <Zap className="w-2.5 h-2.5" />
                        live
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

function OffloadGrandSummary({
  offload,
  copy,
  itemsTotal,
  navigate,
}: Pick<Parameters<typeof OffloadDetailItemsAndCharges>[0], "offload" | "copy" | "itemsTotal" | "navigate">) {
  const formatAmount = useCompactDisplayUsdFormatter();
  return (
    <div className="border rounded-md p-4 flex items-center justify-between bg-muted/20">
      <div>
        <p className="text-sm text-muted-foreground">{copy.originalGrand}</p>
        <p className="text-2xl font-semibold font-mono mt-0.5">{formatAmount(Number(offload.postedLandedValue ?? itemsTotal))}</p>
        {offload.linkedReceipt &&
          offload.liveLandedValue != null &&
          Math.abs(Number(offload.liveLandedValue) - itemsTotal) >= 0.005 && (
            <p className="mt-2 text-sm">Current landed total: {formatAmount(Number(offload.liveLandedValue))}</p>
          )}
      </div>
      <Button
        variant="outline"
        onClick={() => navigate(`/containers/${offload.containerId}`)}
        data-testid="button-goto-container"
      >
        <ExternalLink className="w-4 h-4 me-2" />
        Open Container
      </Button>
    </div>
  );
}

function OffloadChargeSummaryRows({
  offload,
  displayOffloadTotal,
  formatAmount,
}: Pick<Parameters<typeof OffloadDetailItemsAndCharges>[0], "offload" | "displayOffloadTotal"> & {
  formatAmount: ReturnType<typeof useCompactDisplayUsdFormatter>;
}) {
  return (
    <>
      <tr className="bg-muted/30 font-semibold border-t-2">
        <td className="p-3">{uiLabel("totalCharges")}</td>
        <td className="p-3 text-end font-mono">{formatAmount(displayOffloadTotal)}</td>
      </tr>
      <tr className="text-muted-foreground">
        <td className="p-3 text-sm">
          Cost / Bale&nbsp;
          <span className="font-mono text-xs text-muted-foreground">
            ({formatAmount(displayOffloadTotal)} ÷ {formatNumber(Number(offload.totalBales))} bales)
          </span>
        </td>
        <td className="p-3 text-end font-mono font-semibold text-warning-soft-foreground">
          {Number(offload.totalBales) > 0
            ? formatAmount(Math.round((displayOffloadTotal / Number(offload.totalBales)) * 100) / 100)
            : formatAmount(0)}{" "}
          / bale
        </td>
      </tr>
    </>
  );
}