import { ErrorText } from "@/components/error-help/ErrorText";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookText, daybookCatalog } from "@/i18n/catalog/daybook";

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
  const { t } = useModuleTranslation(daybookCatalog);
  const url = "/api/retail/supplier-import/history/" + receiptId;
  const query = useQuery<RetailSupplierPurchaseDetail>({
    queryKey: companyDataKey(url, companyId, "daybook-retail-purchase", voucherId ?? 0),
    queryFn: async () => {
      const response = await fetch(url, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error(t("daybook.couldNotLoadSupplier"));
      const receipt: RetailSupplierPurchaseDetail = await response.json();
      if (
        receipt.operationId !== receiptId ||
        (voucherId !== undefined
          ? receipt.voucherId !== voucherId
          : Number(receipt.purchaseTotal) !== 0 || Number(receipt.baseTotal) !== 0)
      ) {
        throw new Error(t("daybook.receiptPostingHasChanged"));
      }
      return receipt;
    },
    ...frontendQueryPolicies.live,
    staleTime: 0,
    refetchOnMount: "always",
  });
  if (query.isLoading) return <p role="status">{t("daybook.loadingStockReceipt")}</p>;
  if (query.isError || !query.data)
    return (
      <div role="alert" className="space-y-2">
        <p>{t("daybook.couldNotLoadLinked")}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          {t("daybook.tryAgain")}
        </Button>
      </div>
    );
  const receipt = query.data;
  return (
    <section className="space-y-3" data-testid="retail-supplier-receipt-details">
      <h3 className="text-lg font-semibold">{t("daybook.itemsReceived")}</h3>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <strong>{receipt.invoiceReference}</strong>
        <span>{receipt.invoiceDate}</span>
        <span>{receipt.supplierName}</span>
        <span>{receipt.locationName}</span>
        {receipt.sackCode && <span>{receipt.sackCode}</span>}
        {receipt.sackReference && <span>{receipt.sackReference}</span>}
      </div>
      {!receipt.movementsMatch && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("daybook.receiptMovement")}
        </ErrorText>
      )}
      <ReceiptLineTable receipt={receipt} />
      <p className="text-xs text-muted-foreground">{t("daybook.photosCurrentProduct")}</p>
      {voucherId === undefined && <p className="text-sm text-muted-foreground">{t("daybook.zeroValueStock")}</p>}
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
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="w-full max-w-[95vw] md:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("daybook.stockReceipt")}</DialogTitle>
          <DialogDescription>{tNode("daybook.retailSup", { receiptId })}</DialogDescription>
        </DialogHeader>
        <RetailSupplierReceiptDetails companyId={companyId} receiptId={receiptId} />
        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose}>
            {t("daybook.close")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReceiptLineTable({ receipt }: { receipt: RetailSupplierPurchaseDetail }) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const projection = useUsdReportProjection();
  const equivalent = receiptDisplayEquivalent(receipt, projection);
  const money = (value: string | number) => formatMoneyDisplay(value, { currency: receipt.currency });
  return (
    <div className="max-h-[55vh] overflow-auto rounded-md border max-sm:max-h-none max-sm:overflow-visible">
      <MobileCardsTable className="w-full min-w-[600px] text-start text-sm">
        <thead className="sticky top-0 bg-muted">
          <tr>
            {[
              daybookText("daybook.photo"),
              daybookText("daybook.itemVariant"),
              daybookText("daybook.quantity"),
              daybookText("daybook.unitCost"),
              daybookText("daybook.totalCost"),
            ].map((label) => (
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
                  {item.brand}{" "}
                  {item.name || item.category || daybookText("daybook.variantVariantid", { variantId: item.variantId })}
                </strong>
                <div className="text-xs text-muted-foreground">
                  {[item.category, item.color, item.size, item.barcode].filter(Boolean).join(" · ")}
                </div>
              </td>
              <td className="p-2 tabular-nums">{item.quantity}</td>
              <td className="p-2 tabular-nums">
                {item.unitCost == null ? t("daybook.notRecorded") : money(item.unitCost)}
              </td>
              <td className="p-2 tabular-nums">
                {item.unitCost == null ? t("daybook.notRecorded") : money(Number(item.unitCost) * item.quantity)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t bg-muted font-semibold">
          <tr>
            <td colSpan={2} className="p-2">
              {t("daybook.total")}
            </td>
            <td className="p-2">{receipt.totalUnits}</td>
            <td />
            <td className="p-2">
              {money(receipt.purchaseTotal)}
              {equivalent && (
                <div className="text-xs text-muted-foreground">
                  {tNode("daybook.displayEquivalent", { equivalent })}
                </div>
              )}
            </td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}
