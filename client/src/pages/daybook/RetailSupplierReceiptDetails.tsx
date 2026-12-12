import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { receiptDisplayEquivalent } from "@/pages/retail/retailReceiptViewingAmounts";
import { useQuery } from "@tanstack/react-query";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { RetailPhotoGallery } from "@/pages/retail/RetailProductImage";
import type { RetailSupplierPurchaseDetail } from "@/pages/retail/RetailSupplierImportHistoryTypes";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Voucher } from "./types";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function retailPurchaseIdFromVoucher(voucher: Pick<Voucher, "voucherType" | "voucherNumber">): number | null {
  if (voucher.voucherType !== "Journal") return null;
  const match = /^RETAIL-SUP-([1-9]\d*)$/.exec(voucher.voucherNumber);
  const id = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

export function RetailSupplierReceiptDetails({
  companyId,
  receiptId,
  voucherId,
}: {
  companyId: number;
  receiptId: number;
  voucherId?: number;
}) {
  const url = "/api/retail/supplier-import/history/" + receiptId;
  const query = useQuery<RetailSupplierPurchaseDetail>({
    queryKey: companyDataKey(url, companyId, "daybook-retail-purchase", voucherId ?? 0),
    queryFn: async () => {
      const response = await fetch(url, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Could not load supplier receipt");
      const receipt: RetailSupplierPurchaseDetail = await response.json();
      if (
        receipt.operationId !== receiptId ||
        (voucherId !== undefined
          ? receipt.voucherId !== voucherId
          : Number(receipt.purchaseTotal) !== 0 || Number(receipt.baseTotal) !== 0)
      ) {
        throw new Error("Receipt posting has changed; refresh Daybook");
      }
      return receipt;
    },
    ...frontendQueryPolicies.live,
    staleTime: 0,
    refetchOnMount: "always",
  });
  if (query.isLoading) return <p role="status">Loading stock receipt…</p>;
  if (query.isError || !query.data)
    return (
      <div role="alert" className="space-y-2">
        <p>Could not load the linked receipt. Refresh Daybook or try again.</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  const receipt = query.data;
  return (
    <section className="space-y-3" data-testid="retail-supplier-receipt-details">
      <h3 className="text-lg font-semibold">Items received</h3>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <strong>{receipt.invoiceReference}</strong>
        <span>{receipt.invoiceDate}</span>
        <span>{receipt.supplierName}</span>
        <span>{receipt.locationName}</span>
        {receipt.sackCode && <span>{receipt.sackCode}</span>}
        {receipt.sackReference && <span>{receipt.sackReference}</span>}
      </div>
      {!receipt.movementsMatch && (
        <p role="alert" className="text-sm text-destructive">
          Receipt movement history does not reconcile; review in Inventory.
        </p>
      )}
      <ReceiptLineTable receipt={receipt} />
      <p className="text-xs text-muted-foreground">
        Photos are from the current product catalogue. Quantities and costs are from the original receipt.
      </p>
      {voucherId === undefined && (
        <p className="text-sm text-muted-foreground">
          Zero-value stock receipt. No financial posting or supplier balance change.
        </p>
      )}
    </section>
  );
}

export function RetailSupplierReceiptDialog({
  companyId,
  receiptId,
  onClose,
}: {
  companyId: number;
  receiptId: number;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="w-full max-w-[95vw] md:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Stock Receipt</DialogTitle>
          <DialogDescription>RETAIL-SUP-{receiptId}</DialogDescription>
        </DialogHeader>
        <RetailSupplierReceiptDetails companyId={companyId} receiptId={receiptId} />
        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReceiptLineTable({ receipt }: { receipt: RetailSupplierPurchaseDetail }) {
  const projection = useUsdReportProjection();
  const equivalent = receiptDisplayEquivalent(receipt, projection);
  const money = (value: string | number) => formatMoneyDisplay(value, { currency: receipt.currency });
  return (
    <div className="max-h-[55vh] overflow-auto rounded-md border max-sm:max-h-none max-sm:overflow-visible">
      <MobileCardsTable className="w-full min-w-[600px] text-start text-sm">
        <thead className="sticky top-0 bg-muted">
          <tr>
            {["Photo", "Item / Variant", "Quantity", "Unit cost", "Total cost"].map((label) => (
              <th key={label} className="p-2">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {receipt.items.map((item) => (
            <tr key={item.rowNumber} className="border-t">
              <td className="p-2">
                <RetailPhotoGallery images={item.imageUrls ?? []} title={item.name || item.brand || item.barcode} />
              </td>
              <td className="p-2">
                <strong>
                  {item.brand} {item.name || item.category || "Variant #" + item.variantId}
                </strong>
                <div className="text-xs text-muted-foreground">
                  {[item.category, item.color, item.size, item.barcode].filter(Boolean).join(" · ")}
                </div>
              </td>
              <td className="p-2 tabular-nums">{item.quantity}</td>
              <td className="p-2 tabular-nums">{item.unitCost == null ? "Not recorded" : money(item.unitCost)}</td>
              <td className="p-2 tabular-nums">
                {item.unitCost == null ? "Not recorded" : money(Number(item.unitCost) * item.quantity)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t bg-muted font-semibold">
          <tr>
            <td colSpan={2} className="p-2">
              Total
            </td>
            <td className="p-2">{receipt.totalUnits}</td>
            <td />
            <td className="p-2">
              {money(receipt.purchaseTotal)}
              {equivalent && <div className="text-xs text-muted-foreground">Display equivalent: {equivalent}</div>}
            </td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}
