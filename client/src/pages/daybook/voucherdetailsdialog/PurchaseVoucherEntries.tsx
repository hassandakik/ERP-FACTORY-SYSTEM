/**
 * Purchase voucher body: supplier card, item lines and the charges summary.
 *
 * Split out of VoucherDetailsDialog.tsx unchanged, including the POS-user gate
 * that hides rates, totals, supplier balance and the charge breakdown.
 */
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { compareItemNamesAZ } from "@/lib/itemNameSort";
import type { ViewVoucherEntry } from ".././types";
import type { PurchaseOrderDialogData } from "./types";
import { purchaseOrderLinks } from "./purchaseOrderLinks";
import { PurchaseAccountingEntries, purchaseAccountingEntries } from "./PurchaseAccountingEntries";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export function PurchaseVoucherEntries({
  viewVoucherEntries,
  purchaseOrderData,
  poSupplierBalance,
  isPOSUser,
  formatAmount,
  onOpenChange,
  navigate,
  readOnlyPreview = false,
  showAccountingEntries = false,
  entryBalances = {},
}: {
  viewVoucherEntries: ViewVoucherEntry[];
  purchaseOrderData: PurchaseOrderDialogData | null;
  poSupplierBalance: string | null;
  isPOSUser: boolean;
  formatAmount: (amt: number | string | null | undefined) => string;
  onOpenChange: (open: boolean) => void;
  navigate: (path: string) => void;
  readOnlyPreview?: boolean;
  showAccountingEntries?: boolean;
  entryBalances?: Record<number, string>;
}) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const purchaseItems = viewVoucherEntries
    .filter((e) => e.isPurchaseItem)
    .sort((a, b) => compareItemNamesAZ(a.stockItemName || a.accountName, b.stockItemName || b.accountName));
  const showPosting = showAccountingEntries && !isPOSUser;
  const supplierBalanceInPosting = getSupplierBalanceInPosting(
    showPosting,
    purchaseOrderData,
    viewVoucherEntries,
    entryBalances
  );
  const totalQty = purchaseItems.reduce((sum: number, e) => sum + parseFloat(e.quantity || "0"), 0);
  const charges = purchaseOrderData
    ? [
        { label: "Items Total", value: purchaseOrderData.itemsTotal },
        { label: "Freight", value: purchaseOrderData.freight },
        { label: "Fumigation", value: purchaseOrderData.fumigation },
        { label: "Surcharge", value: purchaseOrderData.surcharge },
        { label: "Document Charges", value: purchaseOrderData.documentCharges },
        { label: "Other Charges", value: purchaseOrderData.otherCharges },
        { label: "Discount", value: purchaseOrderData.discount },
      ].filter((c) => c.value != null && parseFloat(String(c.value)) !== 0)
    : [];
  const links = purchaseOrderData ? purchaseOrderLinks(purchaseOrderData, window.location.pathname) : null;
  const showCharges = getShowCharges(isPOSUser, purchaseOrderData, charges, totalQty);
  const renderPoDestination = (order: NonNullable<typeof purchaseOrderData>) => (
    <div>
      <p className="font-semibold text-sm">{order.supplierName || t("daybook.unknownSupplier")}</p>
      {!isPOSUser && !supplierBalanceInPosting && poSupplierBalance != null && (
        <p className="text-xs text-muted-foreground">
          {tNode("daybook.balanceText", {
            poSupplierBalance: <span className="font-mono">{formatAmount(poSupplierBalance)}</span>,
          })}
        </p>
      )}
      {order.containerNumber && (
        <p className="text-xs text-muted-foreground">
          {tNode("daybook.container", { containerNumber: order.containerNumber })}
        </p>
      )}
      {order.destinationCompanyName && (
        <p className="text-xs text-muted-foreground" data-testid="text-po-destination">
          {tNode("daybook.destination", { destinationCompanyName: order.destinationCompanyName })}
        </p>
      )}
    </div>
  );
  return (
    <div>
      {/* Supplier card */}
      {purchaseOrderData && links && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b bg-muted/20">
          {renderPoDestination(purchaseOrderData)}
          {!readOnlyPreview && (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  navigate(links.open);
                }}
                data-testid="button-open-po"
              >
                {t("daybook.open")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  window.open(links.compare, "_blank", "noopener,noreferrer");
                }}
                data-testid="button-compare-po"
              >
                {t("daybook.compare")}
              </Button>
              {!isPOSUser && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    navigate(links.edit);
                  }}
                  data-testid="button-edit-po"
                >
                  {t("daybook.editPo")}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {showPosting && <PurchaseAccountingEntries entries={viewVoucherEntries} entryBalances={entryBalances} />}
      {/* Items table */}
      <Table mobileLayout="cards">
        <ItemNameTableHeader isPOSUser={isPOSUser} />
        <TableBody>
          {purchaseItems.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell className="font-medium">{entry.stockItemName || entry.accountName}</TableCell>
              <TableCell className="text-end font-mono">{parseFloat(entry.quantity || "0")}</TableCell>
              {!isPOSUser && (
                <TableCell className="text-end font-mono">
                  {entry.rate != null ? formatAmount(entry.rate) : "-"}
                </TableCell>
              )}
              {!isPOSUser && (
                <TableCell className="text-end font-mono">
                  {entry.totalAmount != null ? formatAmount(entry.totalAmount) : "-"}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {/* Charges summary */}
      {showCharges && (
        <div className="border-t px-4 py-3 space-y-1">
          {totalQty > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">{t("daybook.totalQty")}</span>
              <span className="font-mono">{totalQty.toLocaleString()}</span>
            </div>
          )}
          {charges.map((c) => (
            <div key={c.label} className="flex justify-between text-sm">
              <span className="text-muted-foreground">{c.label}</span>
              <span className="font-mono">{formatAmount(c.value)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ItemNameTableHeader({ isPOSUser }: { isPOSUser: boolean }) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{t("daybook.itemName")}</TableHead>
        <TableHead className="text-end">{t("daybook.qty")}</TableHead>
        {!isPOSUser && <TableHead className="text-end">{t("daybook.rate")}</TableHead>}
        {!isPOSUser && <TableHead className="text-end">{t("daybook.total")}</TableHead>}
      </TableRow>
    </TableHeader>
  );
}

function getShowCharges(
  isPOSUser: boolean,
  purchaseOrderData: PurchaseOrderDialogData | null,
  charges: { label: string; value: string | number | null | undefined }[],
  totalQty: number
) {
  return !isPOSUser && purchaseOrderData && !(charges.length === 0 && totalQty === 0);
}

function getSupplierBalanceInPosting(
  showPosting: boolean,
  purchaseOrderData: PurchaseOrderDialogData | null,
  viewVoucherEntries: ViewVoucherEntry[],
  entryBalances: Record<number, string>
) {
  return (
    showPosting &&
    !!purchaseOrderData?.supplierId &&
    purchaseAccountingEntries(viewVoucherEntries).some(
      (entry) => entry.supplierId === purchaseOrderData.supplierId && entryBalances[entry.id] !== undefined
    )
  );
}
