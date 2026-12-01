// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { confirmAction } from "@/components/ConfirmHost";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { RetailVariantAction } from "./RetailCatalogList";
import type { RetailLabelRequestItem } from "./retailLabels";
import { deleteVariantWithSupplierCredit, refreshRetailCatalog } from "./retailInventoryActions";
import type { RetailInventoryToast } from "./retailInventoryLabelSelection";
import type { RetailProduct, RetailVariant } from "./retailInventoryTypes";
import type { RetailInventoryViewState } from "./useRetailInventoryViewState";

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

/** Edit, archive/restore and delete handlers for retail styles and variants. */
export function createRetailRecordActions(ctx: RetailRecordActionsContext) {
  const { recordChanges, companyRole, labelItemFor, toast } = ctx;
  const {
    setEditingProduct,
    setEditorOpen,
    setLabelItems,
    setLabelOpen,
    setSelected,
    deletingVariants,
    selectionCache,
  } = ctx.state;
  const openEditor = (product: RetailProduct) => {
    if (!recordChanges.allowed) return;
    setEditingProduct(product);
    setEditorOpen(true);
  };
  const refreshCatalog = refreshRetailCatalog;
  const setProductActive = async (product: RetailProduct, active: boolean) => {
    if (!recordChanges.allowed) return;
    if (!active && !(await confirmAction({ title: `Archive ${product.name}? Its sales and stock history are kept.` })))
      return;
    try {
      await apiRequest("PATCH", `/api/retail/products/${product.id}/active`, { active });
      await refreshCatalog();
      toast({ title: active ? "Style restored" : "Style archived" });
    } catch (error) {
      toast({ title: "Could not update style", description: (error as Error).message, variant: "destructive" });
    }
  };
  const handleVariantAction = async (action: RetailVariantAction, product: RetailProduct, variant: RetailVariant) => {
    if (action === "print") {
      setLabelItems([labelItemFor(product, variant)]);
      setLabelOpen(true);
    } else if (action === "delete") {
      if (!recordChanges.allowed || !["Admin", "Owner", "Developer"].includes(companyRole ?? "")) return;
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
        await refreshCatalog();
        await queryClient.invalidateQueries();
        toast({
          title: "Item deleted",
          description: "Supplier balance reduced by " + deleted.credit + " · Original invoice #" + deleted.voucherId,
        });
      } catch (error) {
        toast({ title: "Could not delete item", description: (error as Error).message, variant: "destructive" });
      } finally {
        deletingVariants.current.delete(variant.id);
      }
    } else {
      if (!recordChanges.allowed) return;
      const active = action === "restore";
      try {
        await apiRequest("PATCH", `/api/retail/variants/${variant.id}/active`, { active });
        await refreshCatalog();
        toast({
          title: active ? "Variant restored" : "Variant archived",
          description: `${variant.color} / ${variant.size}`,
        });
      } catch (error) {
        toast({ title: "Could not update variant", description: (error as Error).message, variant: "destructive" });
      }
    }
  };
  return { openEditor, setProductActive, handleVariantAction };
}
