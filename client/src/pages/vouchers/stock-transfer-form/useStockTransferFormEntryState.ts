// Extracted from ./useStockTransferFormState.ts
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import type { StockTransferFormData } from "../stocktransferform/types";
import { stockTransferFormSchema } from "../stocktransferform/utils";
import { type TransferInventoryItem, usePendingTransferRevisions } from "./useTransferFormDerived";
import type { TransferImportValidationResult, TransferRevision } from "./transferFormTypes";
import type { useStockTransferFormQueries } from "./useStockTransferFormQueries";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
export function useStockTransferFormEntryState(
  {
    stockTransferToEdit,
    lastKnownTransferIdRef,
    posLocationId,
    locations,
    posLocationName,
  }: Pick<
    ReturnType<typeof useStockTransferFormQueries>,
    "stockTransferToEdit" | "lastKnownTransferIdRef" | "posLocationId" | "locations" | "posLocationName"
  >,
  isPOS: boolean
) {
  const stableTransferId = stockTransferToEdit?.id ?? lastKnownTransferIdRef.current;

  const { data: transferRevisions = [] } = useQuery<TransferRevision[]>({
    queryKey: [API.stockTransfers.root.path, stableTransferId, "revisions"],
    queryFn: async () => {
      const res = await fetch(`/api/stock-transfers/${stableTransferId}/revisions`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch revisions");
      return res.json();
    },
    enabled: !!stableTransferId,
  });

  const pendingTransferRevisions = usePendingTransferRevisions(transferRevisions);

  const stockTransferForm = useForm<StockTransferFormData>({
    resolver: zodResolver(stockTransferFormSchema),
    defaultValues: {
      voucherDate: new Date(),
      destinationLocationId: 0,
      entries: [
        {
          sourceLocationId: 0,
          sourceLocationName: "",
          stockItemId: 0,
          stockItemCode: "",
          stockItemName: "",
          quantity: "",
          rate: "",
        },
      ],
      notes: "",
      optional: false,
    },
  });

  const {
    fields: transferFields,
    append: appendTransfer,
    replace: replaceTransfer,
    remove: removeTransfer,
  } = useFieldArray({
    control: stockTransferForm.control,
    name: "entries",
  });
  const transferEntries = stockTransferForm.watch("entries");
  const transferTotal = transferEntries.reduce(
    (sum, entry) => sum + parseFloat(entry.quantity || "0") * parseFloat(entry.rate || "0"),
    0
  );

  const [activeTransferRow, setActiveTransferRow] = useState<number | null>(null);
  const [transferInventorySource, setTransferInventorySource] = useState<number | null>(
    isPOS && posLocationId ? posLocationId : null
  );
  const [transferSearchTerm, setTransferSearchTerm] = useState("");
  const [transferHighlightedIndex, setTransferHighlightedIndex] = useState(0);
  const [transferSourceSearchTerm, setTransferSourceSearchTerm] = useState("");
  const [transferSourceHighlightedIndex, setTransferSourceHighlightedIndex] = useState(0);
  const [showSourceSidebar, setShowSourceSidebar] = useState(false);
  const [showItemSidebar, setShowItemSidebar] = useState(false);
  const [activeFieldType, setActiveFieldType] = useState<"source" | "item" | null>(null);
  const transferSidebarRef = useRef<HTMLDivElement>(null);
  const transferFocusIdRef = useRef(0);

  const [posSelectedSourceId, setPosSelectedSourceId] = useState<number | null>(posLocationId ?? null);
  const posSelectedSourceName = isPOS
    ? locations.find((l) => l.id === posSelectedSourceId)?.name || posLocationName
    : "";

  const [transferRevisionDialogOpen, setTransferRevisionDialogOpen] = useState(false);
  const [transferRevisionNote, setTransferRevisionNote] = useState("");
  const [isTransferSavingRevision, setIsTransferSavingRevision] = useState(false);
  const [transferRevisionsExpanded, setTransferRevisionsExpanded] = useState(false);
  const [approveRevisionTarget, setApproveRevisionTarget] = useState<TransferRevision | null>(null);
  const [transferQtyDraft, setTransferQtyDraft] = useState<Record<number | string, string>>({});

  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [posImportDialogOpen, setPosImportDialogOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{
    items: { rowNum: number; barcode: string; quantity: number; sourceLocation?: string }[];
    totalItems?: number;
    fileName?: string;
  } | null>(null);
  const [importValidationResult, setImportValidationResult] = useState<TransferImportValidationResult | null>(null);
  const [importDestLocation, setImportDestLocation] = useState<string>("");
  const [importDate, setImportDate] = useState<string>(toIsoLocalDate(new Date()));
  const [importNotes, setImportNotes] = useState<string>("");
  const [importConfirmDialogOpen, setImportConfirmDialogOpen] = useState(false);

  const importIsValidated = importValidationResult !== null;
  const importHasErrors = importValidationResult?.errors && importValidationResult.errors.length > 0;
  const importValidItems = importValidationResult?.validatedItems?.filter((item) => !item.error) || [];
  const importValidItemsCount = importValidItems.length;
  const importTotalItemsCount = importValidationResult?.validatedItems?.length || 0;

  const { data: transferInventory = [] } = useQuery<TransferInventoryItem[]>({
    queryKey: transferInventorySource ? [`/api/locations/${transferInventorySource}/inventory`] : [],
    enabled: !!transferInventorySource && transferInventorySource > 0,
  });
  useEffect(() => {
    if (isPOS && posSelectedSourceId && posSelectedSourceName) {
      const entries = stockTransferForm.getValues("entries");
      entries.forEach((_, index) => {
        stockTransferForm.setValue(`entries.${index}.sourceLocationId`, posSelectedSourceId);
        stockTransferForm.setValue(`entries.${index}.sourceLocationName`, posSelectedSourceName);
      });
      setTransferInventorySource(posSelectedSourceId);
    }
  }, [isPOS, posSelectedSourceId, posSelectedSourceName, stockTransferForm]);
  return {
    stableTransferId,
    transferRevisions,
    pendingTransferRevisions,
    stockTransferForm,
    transferFields,
    appendTransfer,
    replaceTransfer,
    removeTransfer,
    transferEntries,
    transferTotal,
    activeTransferRow,
    setActiveTransferRow,
    transferInventorySource,
    setTransferInventorySource,
    transferSearchTerm,
    setTransferSearchTerm,
    transferHighlightedIndex,
    setTransferHighlightedIndex,
    transferSourceSearchTerm,
    setTransferSourceSearchTerm,
    transferSourceHighlightedIndex,
    setTransferSourceHighlightedIndex,
    showSourceSidebar,
    setShowSourceSidebar,
    showItemSidebar,
    setShowItemSidebar,
    activeFieldType,
    setActiveFieldType,
    transferSidebarRef,
    transferFocusIdRef,
    posSelectedSourceId,
    setPosSelectedSourceId,
    posSelectedSourceName,
    transferRevisionDialogOpen,
    setTransferRevisionDialogOpen,
    transferRevisionNote,
    setTransferRevisionNote,
    isTransferSavingRevision,
    setIsTransferSavingRevision,
    transferRevisionsExpanded,
    setTransferRevisionsExpanded,
    approveRevisionTarget,
    setApproveRevisionTarget,
    transferQtyDraft,
    setTransferQtyDraft,
    importDialogOpen,
    setImportDialogOpen,
    posImportDialogOpen,
    setPosImportDialogOpen,
    importFile,
    setImportFile,
    importPreview,
    setImportPreview,
    importValidationResult,
    setImportValidationResult,
    importDestLocation,
    setImportDestLocation,
    importDate,
    setImportDate,
    importNotes,
    setImportNotes,
    importConfirmDialogOpen,
    setImportConfirmDialogOpen,
    importIsValidated,
    importHasErrors,
    importValidItemsCount,
    importTotalItemsCount,
    transferInventory,
  };
}
