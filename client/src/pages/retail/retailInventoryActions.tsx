import { Printer } from "lucide-react";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { RetailProduct, RetailVariant } from "./retailInventoryTypes";
import { phoneActionBarClasses } from "@/components/ui/phone-action-bar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

/** Every cached query that shows Retail catalog stock, styles or variants. */
export function refreshRetailCatalog() {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
  ]);
}

interface SupplierCreditPreview {
  supplierName: string;
  quantity: number;
  barcode: string;
  currency: string;
  amount: string;
  confirmationHash: string;
}

/**
 * Preview, confirm and post the supplier-credit deletion of one received variant.
 * Returns null when the user cancels; throws when stock changed since the preview.
 */
export async function deleteVariantWithSupplierCredit(
  product: RetailProduct,
  variant: RetailVariant
): Promise<{ credit: string; voucherId: number } | null> {
  const url = "/api/retail/variants/" + variant.id + "/supplier-credit-delete";
  const preview = (await (await apiRequest("POST", url, { mode: "preview" })).json()) as SupplierCreditPreview;
  if (preview.barcode !== variant.barcode || preview.quantity !== variant.quantity) {
    await refreshRetailCatalog();
    throw new Error("Stock changed. Review the updated inventory and try again.");
  }
  const credit = preview.currency === "USD" ? "$" + preview.amount : preview.currency + " " + preview.amount;
  const confirmed = await confirmAction({
    title: "Delete item and reduce supplier balance?",
    description:
      "The item and its cost are removed from the original supplier invoice. No separate credit voucher is created; the audit history is retained.",
    tone: "destructive",
    confirmText: "Delete item",
    details: [
      { label: "Item", value: product.name + " (" + variant.color + " / " + variant.size + ")" },
      { label: "Quantity to remove", value: preview.quantity },
      { label: "Supplier", value: preview.supplierName },
      { label: "Amount deducted", value: credit },
    ],
  });
  if (!confirmed) return null;
  const response = await apiRequest("POST", url, { mode: "delete", confirmationHash: preview.confirmationHash });
  const result = (await response.json()) as { voucherId: number };
  return { credit, voucherId: result.voucherId };
}

interface LabelSelectionBarProps {
  count: number;
  printDisabled: boolean;
  onClear: () => void;
  onPrint: () => void;
}

/** Fixed bottom bar for the barcodes selected for label printing. */
export function RetailLabelSelectionBar({ count, printDisabled, onClear, onPrint }: LabelSelectionBarProps) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (count === 0) return null;
  return (
    <div data-phone-action-bar="true" className={phoneActionBarClasses}>
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm" data-i18n-ui>
          {tNode("retail.retailInventoryActions.selectedForLabels", { count })}
        </span>
        <Button variant="ghost" onClick={onClear}>
          {t("retail.retailInventoryActions.clear")}
        </Button>
        <Button disabled={printDisabled} onClick={onPrint}>
          <Printer className="me-2 h-4 w-4" /> {t("retail.retailInventoryActions.printLabels")}
        </Button>
      </div>
    </div>
  );
}
