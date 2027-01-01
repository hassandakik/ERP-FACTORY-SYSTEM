// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { confirmAction } from "@/components/ConfirmHost";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
import type { RetailVariantAction } from "./RetailCatalogList";
import type { RetailLabelRequestItem } from "./retailLabels";
import { deleteVariantWithSupplierCredit, refreshRetailCatalog } from "./retailInventoryActions";
import type { RetailInventoryToast } from "./retailInventoryLabelSelection";
import type { RetailProduct, RetailVariant } from "./retailInventoryTypes";
import type { RetailInventoryViewState } from "./useRetailInventoryViewState";
import { retailText } from "@/i18n/catalog/retail";
import { refreshListsAndWait } from "@/lib/refreshGroups";

export interface RetailRecordActionsContext {
  recordChanges: ExistingRecordChangeAccess;
  companyRole: string | undefined;
  state: Pick<
    RetailInventoryViewState,
    | "setEditingProduct"
    | "setEditorOpen"
    | "setLabelItems"
    | "setLabelOpen"
    | "setSelected"
    | "deletingVariants"
    | "selectionCache"
  >;
  labelItemFor: (product: RetailProduct, variant: RetailVariant) => RetailLabelRequestItem;
  toast: RetailInventoryToast;
}

const VARIANT_DELETE_ROLES = ["Admin", "Owner", "Developer"];

async function deleteRetailVariant(ctx: RetailRecordActionsContext, product: RetailProduct, variant: RetailVariant) {
  const { recordChanges, companyRole, toast } = ctx;
  const { setSelected, deletingVariants, selectionCache } = ctx.state;
  if (!recordChanges.allowed || !VARIANT_DELETE_ROLES.includes(companyRole ?? "")) return;
  if (deletingVariants.current.has(variant.id)) return;
  deletingVariants.current.add(variant.id);
  try {
    const deleted = await deleteVariantWithSupplierCredit(product, variant);
    if (!deleted) return;
    selectionCache.current.delete(variant.id);
    setSelected((previous) => {
      const next = new Set(previous);
      next.delete(variant.id);
      return next;
    });
    await refreshRetailCatalog();
    await refreshListsAndWait([{}]);
    toast({
      title: retailText("retail.retailInventoryRecordActions.itemDeleted"),
      description: retailText("retail.supplierBalanceReducedByCredit", {
        credit: deleted.credit,
        voucherId: deleted.voucherId,
      }),
    });
  } catch (error) {
    toast({
      title: retailText("retail.retailInventoryRecordActions.couldNotDeleteItem"),
      description: (error as Error).message,
      variant: "destructive",
    });
  } finally {
    deletingVariants.current.delete(variant.id);
  }
}

async function setRetailVariantActive(ctx: RetailRecordActionsContext, variant: RetailVariant, active: boolean) {
  const { recordChanges, toast } = ctx;
  if (!recordChanges.allowed) return;
  try {
    await apiRequest("PATCH", `/api/retail/variants/${variant.id}/active`, { active });
    await refreshRetailCatalog();
    toast({
      title: active ? retailText("retail.variantRestored") : retailText("retail.variantArchived"),
      description: `${variant.color} / ${variant.size}`,
    });
  } catch (error) {
    toast({
      title: retailText("retail.retailInventoryRecordActions.couldNotUpdateVariant"),
      description: (error as Error).message,
      variant: "destructive",
    });
  }
}

/** Edit, archive/restore and delete handlers for retail styles and variants. */
export function createRetailRecordActions(ctx: RetailRecordActionsContext) {
  const { recordChanges, labelItemFor, toast } = ctx;
  const { setEditingProduct, setEditorOpen, setLabelItems, setLabelOpen } = ctx.state;
  const openEditor = (product: RetailProduct) => {
    if (!recordChanges.allowed) return;
    setEditingProduct(product);
    setEditorOpen(true);
  };
  const refreshCatalog = refreshRetailCatalog;
  const setProductActive = async (product: RetailProduct, active: boolean) => {
    if (!recordChanges.allowed) return;
    if (!active && !(await confirmAction({ title: retailText("retail.archiveItsSalesAnd", { name: product.name }) })))
      return;
    try {
      await apiRequest("PATCH", `/api/retail/products/${product.id}/active`, { active });
      await refreshCatalog();
      toast({ title: active ? retailText("retail.styleRestored") : retailText("retail.styleArchived") });
    } catch (error) {
      toast({
        title: retailText("retail.retailInventoryRecordActions.couldNotUpdateStyle"),
        description: (error as Error).message,
        variant: "destructive",
      });
    }
  };
  const handleVariantAction = async (action: RetailVariantAction, product: RetailProduct, variant: RetailVariant) => {
    if (action === "print") {
      setLabelItems([labelItemFor(product, variant)]);
      setLabelOpen(true);
    } else if (action === "delete") {
      await deleteRetailVariant(ctx, product, variant);
    } else {
      await setRetailVariantActive(ctx, variant, action === "restore");
    }
  };
  return { openEditor, setProductActive, handleVariantAction };
}
