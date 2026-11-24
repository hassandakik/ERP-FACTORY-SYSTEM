// Extracted from ./OffloadDetail.tsx
import { offloadItemDisplayName } from "@shared/offloadItemSort";
import { ExternalLink, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChargeRow, formatAmount, formatNumber } from "./OffloadDetailChargeRow";
import type { OffloadDetailData } from "@/pages/OffloadDetailChargeRow";
import type { useOffloadDetailData } from "./useOffloadDetailData";
import type { useOffloadDetailTotals } from "./useOffloadDetailTotals";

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
  return (
    <>
      {offload.items.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-2 text-muted-foreground uppercase tracking-wide">Stock Items</p>
          <div className="border rounded-md overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-30 bg-muted">
                <tr className="border-b bg-muted/40">
                  <th className="text-left p-3 font-medium">Item</th>
                  <th className="text-right p-3 font-medium">{copy.offloaded}</th>
                  <th className="text-right p-3 font-medium">{copy.returned}</th>
                  <th className="text-right p-3 font-medium">{copy.netQty}</th>
                  <th className="text-right p-3 font-medium">Rate</th>
                  <th className="text-right p-3 font-medium">{copy.originalLanded}</th>
                </tr>
              </thead>
              <tbody>
                {sortedItems.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="p-3">{offloadItemDisplayName(item)}</td>
                    <td className="p-3 text-right font-mono">{formatNumber(Number(item.quantity))}</td>
                    <td className="p-3 text-right font-mono text-amber-600">
                      {Number(item.returnedQty || 0) ? `-${formatNumber(Number(item.returnedQty))}` : "—"}
                    </td>
                    <td className="p-3 text-right font-mono font-semibold">
                      {formatNumber(Number(item.netQty ?? item.quantity))}
                    </td>
                    <td className="p-3 text-right font-mono">{formatAmount(Number(item.rate))}</td>
                    <td className="p-3 text-right font-mono">{formatAmount(Number(item.totalValue))}</td>
                  </tr>
                ))}
                <tr className="border-t-2 bg-muted/20 font-medium">
                  <td className="p-3">Total</td>
                  <td className="p-3 text-right font-mono">
                    {formatNumber(offload.items.reduce((s, i) => s + Number(i.quantity), 0))}
                  </td>
                  <td className="p-3 text-right font-mono text-amber-600">
                    {formatNumber(offload.items.reduce((s, i) => s + Number(i.returnedQty || 0), 0))}
                  </td>
                  <td className="p-3 text-right font-mono">
                    {formatNumber(Number(offload.netTotalBales ?? offload.totalBales))}
                  </td>
                  <td></td>
                  <td className="p-3 text-right font-mono">{formatAmount(itemsTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {hasSupplierReturns && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">{copy.offloadReturnNotice}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm mt-3">
            <div>
              <p className="text-muted-foreground">Total Bales</p>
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
          <p className="text-sm font-medium text-muted-foreground uppercase tracking-wide">Import Charges</p>
          {live?.hasVouchers && (
            <Badge variant="outline" className="text-xs gap-1">
              <Zap className="w-3 h-3" />
              Landing charges from live vouchers
            </Badge>
          )}
        </div>
        <div className="border rounded-md overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="text-left p-3 font-medium">Charge</th>
                <th className="text-right p-3 font-medium w-36">Amount</th>
              </tr>
            </thead>
            <tbody>
              {/* ── Landing / Local Charges ── */}
              <tr className="bg-muted/20">
                <td
                  colSpan={2}
                  className="px-3 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                >
                  Landing Charges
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
                    <td className="p-3 pl-5">{c.chargeType}</td>
                    <td className="p-3 text-right font-mono">{formatAmount(Number(c.amount))}</td>
                  </tr>
                ))}
              {displayAddlCharges > 0 && (
                <tr className="border-b">
                  <td className="p-3 pl-5 flex items-center gap-1">
                    Additional Charges
                    {live?.hasVouchers && (
                      <Badge variant="outline" className="text-[11px] px-1 py-0 gap-0.5">
                        <Zap className="w-2.5 h-2.5" />
                        live
                      </Badge>
                    )}
                  </td>
                  <td className="p-3 text-right font-mono">{formatAmount(displayAddlCharges)}</td>
                </tr>
              )}
              {/* ── Grand Total + Cost/Bale ── */}
              <tr className="bg-muted/30 font-semibold border-t-2">
                <td className="p-3">Total Charges</td>
                <td className="p-3 text-right font-mono">{formatAmount(displayOffloadTotal)}</td>
              </tr>
              <tr className="text-muted-foreground">
                <td className="p-3 text-sm">
                  Cost / Bale&nbsp;
                  <span className="font-mono text-xs text-muted-foreground">
                    ({formatAmount(displayOffloadTotal)} ÷ {formatNumber(Number(offload.totalBales))} bales)
                  </span>
                </td>
                <td className="p-3 text-right font-mono font-semibold text-amber-600 dark:text-amber-400">
                  {Number(offload.totalBales) > 0
                    ? formatAmount(Math.round((displayOffloadTotal / Number(offload.totalBales)) * 100) / 100)
                    : formatAmount(0)}{" "}
                  / bale
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="border rounded-md p-4 flex items-center justify-between bg-muted/20">
        <div>
          <p className="text-sm text-muted-foreground">{copy.originalGrand}</p>
          <p className="text-2xl font-semibold font-mono mt-0.5">{formatAmount(itemsTotal)}</p>
        </div>
        <Button
          variant="outline"
          onClick={() => navigate(`/containers/${offload.containerId}`)}
          data-testid="button-goto-container"
        >
          <ExternalLink className="w-4 h-4 mr-2" />
          Open Container
        </Button>
      </div>
    </>
  );
}
