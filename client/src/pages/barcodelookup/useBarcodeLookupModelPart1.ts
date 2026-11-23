// Extracted from ./useBarcodeLookupModel.tsx
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { WeightEditBale } from "@/components/BaleWeightEditDialog";
import type { ArticleLookupResult, ReferenceLookupResult, SearchMode, SwapPreview } from "./types";

export function useBarcodeLookupModelPart1() {
  const [searchMode, setSearchMode] = useState<SearchMode>("reference");
  const [searchValue, setSearchValue] = useState("");
  const [articleResult, setArticleResult] = useState<ArticleLookupResult | null>(null);
  const [referenceResult, setReferenceResult] = useState<ReferenceLookupResult | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showRestoreDeletedDialog, setShowRestoreDeletedDialog] = useState(false);
  const [restoreReason, setRestoreReason] = useState("");
  const [showChangeProductDialog, setShowChangeProductDialog] = useState(false);
  const [changeProductSearch, setChangeProductSearch] = useState("");
  const [selectedNewProductId, setSelectedNewProductId] = useState<number | null>(null);
  const [showReturnToStockDialog, setShowReturnToStockDialog] = useState(false);
  const [showSwapDialog, setShowSwapDialog] = useState(false);
  const [swapRef, setSwapRef] = useState("");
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
    changeProductSearch,
    setChangeProductSearch,
    selectedNewProductId,
    setSelectedNewProductId,
    showReturnToStockDialog,
    setShowReturnToStockDialog,
    showSwapDialog,
    setShowSwapDialog,
    swapRef,
    setSwapRef,
    swapPreview,
    setSwapPreview,
    weightEditBale,
    setWeightEditBale,
    toast,
    recordChanges,
  };
}
