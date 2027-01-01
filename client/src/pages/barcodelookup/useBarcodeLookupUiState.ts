// Extracted from ./useBarcodeLookupModel.tsx
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { WeightEditBale } from "@/components/BaleWeightEditDialog";
import type { ArticleLookupResult, ReferenceLookupResult, SearchMode, SwapPreview } from "./types";

const changeProductSchema = z.object({
  changeProductSearch: z.string(),
  selectedNewProductId: z.number().nullable(),
});

const swapSchema = z.object({
  swapRef: z.string(),
});

export function useBarcodeLookupUiState() {
  const [searchMode, setSearchMode] = useState<SearchMode>("reference");
  const [searchValue, setSearchValue] = useState("");
  const [articleResult, setArticleResult] = useState<ArticleLookupResult | null>(null);
  const [referenceResult, setReferenceResult] = useState<ReferenceLookupResult | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showRestoreDeletedDialog, setShowRestoreDeletedDialog] = useState(false);
  const [restoreReason, setRestoreReason] = useState("");
  const [showChangeProductDialog, setShowChangeProductDialog] = useState(false);
  const changeProductForm = useFormDialogForm(changeProductSchema, {
    changeProductSearch: "",
    selectedNewProductId: null,
  });
  const [changeProductSearch, setChangeProductSearch] = useFormDialogValue(changeProductForm, "changeProductSearch");
  const [selectedNewProductId, setSelectedNewProductId] = useFormDialogValue(changeProductForm, "selectedNewProductId");
  const [showReturnToStockDialog, setShowReturnToStockDialog] = useState(false);
  const [showSwapDialog, setShowSwapDialog] = useState(false);
  const swapForm = useFormDialogForm(swapSchema, { swapRef: "" });
  const [swapPreview, setSwapPreview] = useState<SwapPreview | null>(null);
  const [weightEditBale, setWeightEditBale] = useState<WeightEditBale | null>(null);

  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  return {
    searchMode,
    setSearchMode,
    searchValue,
    setSearchValue,
    articleResult,
    setArticleResult,
    referenceResult,
    setReferenceResult,
    showDeleteDialog,
    setShowDeleteDialog,
    showRestoreDeletedDialog,
    setShowRestoreDeletedDialog,
    restoreReason,
    setRestoreReason,
    showChangeProductDialog,
    setShowChangeProductDialog,
    changeProductForm,
    changeProductSearch,
    setChangeProductSearch,
    selectedNewProductId,
    setSelectedNewProductId,
    showReturnToStockDialog,
    setShowReturnToStockDialog,
    showSwapDialog,
    setShowSwapDialog,
    swapForm,
    swapPreview,
    setSwapPreview,
    weightEditBale,
    setWeightEditBale,
    toast,
    recordChanges,
  };
}
