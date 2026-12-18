// Extracted from ./FactorySupplierReturns.tsx to keep that module under the source-size cap.
import Decimal from "decimal.js";
import { Button } from "@/components/ui/button";
import { money } from "./useFactorySupplierReturns";
import { useFactorySupplierReturnsState } from "./useFactorySupplierReturnsState";
import { SupplierReturnHistoryTable } from "./SupplierReturnHistoryTable";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function FactorySupplierReturnsSection({
  busy,
  copy,
  detailRows,
  exportPostedBatch,
  exportingBatch,
  history,
  openBatch,
  selectedBatch,
}: Pick<
  ReturnType<typeof useFactorySupplierReturnsState>,
  "busy" | "copy" | "detailRows" | "exportPostedBatch" | "exportingBatch" | "history" | "openBatch" | "selectedBatch"
>) {
  return (
    <div className="rounded-lg border overflow-hidden">
      <div className="p-4 flex items-center justify-between">
        <strong>{copy.history}</strong>
        <Button variant="outline" size="sm" onClick={() => void history.refetch()}>
          {copy.refresh}
        </Button>
      </div>
      <SupplierReturnHistoryTable
        busy={busy}
        copy={copy}
        exportPostedBatch={exportPostedBatch}
        exportingBatch={exportingBatch}
        history={history}
        openBatch={openBatch}
        selectedBatch={selectedBatch}
      />
      {selectedBatch !== null && (
        <div className="border-t p-4 space-y-2">
          <strong>
            {copy.batch} #{selectedBatch} — {copy.breakdown}
          </strong>
          <div className="overflow-x-auto">
            <MobileCardsTable className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  {[
                    copy.article,
                    copy.itemName,
                    copy.container,
                    copy.originalOffload,
                    copy.supplier,
                    copy.qtyRemoved,
                    copy.supplierCredit,
                    copy.stockCost,
                    copy.voucher,
                    copy.inputRows,
                    copy.purchasePerBale,
                    copy.inventoryPerBale,
                    copy.variance,
                  ].map((x) => (
                    <th key={x} className="p-2 text-start">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detailRows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="p-2 font-mono">{r.articleCode}</td>
                    <td className="p-2">{r.itemName}</td>
                    <td className="p-2">{r.containerNumber}</td>
                    <td className="p-2">#{r.offloadId}</td>
                    <td className="p-2">{r.supplier}</td>
                    <td className="p-2 font-mono">{r.quantity}</td>
                    <td className="p-2">{money(r.supplierCreditUsd)}</td>
                    <td className="p-2">{money(r.inventoryReductionUsd)}</td>
                    <td className="p-2">{r.voucherNumber}</td>
                    <td className="p-2 text-xs">
                      {r.requestedRows
                        ?.map((a) => `#${a.inputRow}: ${a.allocatedQuantity}/${a.requestedQuantity}`)
                        .join(", ") || "—"}
                    </td>
                    <td className="p-2 font-mono">
                      {r.sourcePurchaseRate == null ? "—" : money(r.sourcePurchaseRate)}
                    </td>
                    <td className="p-2 font-mono">
                      {new Decimal(r.quantity).gt(0)
                        ? money(new Decimal(r.inventoryReductionUsd).div(r.quantity).toFixed(7))
                        : "—"}
                    </td>
                    <td className="p-2 font-mono">
                      {money(new Decimal(r.inventoryReductionUsd).minus(r.supplierCreditUsd).toFixed(2))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </MobileCardsTable>
          </div>
        </div>
      )}
    </div>
  );
}
