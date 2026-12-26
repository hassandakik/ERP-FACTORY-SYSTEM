import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import type { StockTransferRow } from "./StockTransferRow";
export type { StockTransferRow } from "./StockTransferRow";
// Extracted from ./StockTransfers.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { type SetStateAction, type Dispatch, useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useDebounce } from "@/hooks/use-debounce";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowRight, Package, Save, X } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { ErpField, ErpFormActions, ErpPendingButton, useErpDateFormat } from "@/erp-core";
import { erpCompanyDataKey, erpRequestUrl, invalidateErpDataFamilies } from "@/erp-core/erpData";
import { getDefaultPeriodValue, PeriodFilterValue } from "@/components/ui/period-filter";
import { usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";
import { useCompany } from "@/contexts/CompanyContext";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import { stockTransferContract, stockTransferKinds, stockTransferValues } from "@shared/stockTransferHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesToolsHubCatalog } from "@/i18n/catalog/sales-tools-hub";
import { saveErrorToast } from "@/lib/saveErrorToast";

export interface StockTransfersProps {
  hideVoucherNotes?: boolean;
}

interface StockTransferFilters extends Record<string, unknown> {
  period: PeriodFilterValue;
  search: string;
}

function createStockTransferFilters(): StockTransferFilters {
  return { period: getDefaultPeriodValue(), search: "" };
}

export function useStockTransfersState({ hideVoucherNotes = false }: StockTransfersProps) {
  const [, setLocation] = useLocation();
  const { formatAmount } = useCurrencyContext();
  const { formatShortDate: formatDate } = useErpDateFormat();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();

  const {
    filters: { period, search },
    setFilter,
    resetFilters,
    hasActiveFilters,
  } = usePaginatedFilterState<StockTransferFilters>({
    createInitialFilters: createStockTransferFilters,
    storageKey: selectedCompany?.id ? `erp-stock-transfers-filters-v1:${selectedCompany.id}` : undefined,
  });
  const debouncedSearch = useDebounce(search, 300);
  const [editingTransfer, setEditingTransfer] = useState<StockTransferRow | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const [headerFilters, setHeaderFiltersState] = useState("");
  const setHeaderFilters = (value: string) => {
    setHeaderFiltersState(value);
    setEditingTransfer(null);
  };
  useEffect(() => {
    setHeaderFiltersState("");
    setEditingTransfer(null);
  }, [selectedCompany?.id, selectedCompany?.role, hideVoucherNotes]);

  const startDate = period.fromDate ?? "";
  const endDate = period.toDate ?? "";

  const queryUrl = erpRequestUrl("/api/stock-transfers/list", { startDate, endDate });
  const {
    data: transfers = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<StockTransferRow[]>({
    queryKey: erpCompanyDataKey(queryUrl, selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(queryUrl, { credentials: "include" });
      await throwIfResNotOk(res);
      return res.json();
    },
    enabled: selectedCompany?.id != null,
  });

  const updateNotesMutation = useUpdateNotesMutation(toast, setEditingTransfer);

  const searchFiltered = transfers.filter((t) => {
    if (!debouncedSearch.trim()) return true;
    return searchAny(
      debouncedSearch,
      hideVoucherNotes ? null : t.voucherNumber,
      t.sourceLocationName,
      t.destinationLocationName,
      hideVoucherNotes ? null : t.notes,
      ...(t.stockItemNames ?? [])
    );
  });
  const headers = stockTransferContract.parse(headerFilters || undefined) ?? stockTransferContract.empty;
  // A hidden field must not retain a filtering/sorting rule after switching to the restricted view.
  const permittedHeaders = { ...headers, filters: { ...headers.filters }, conditions: { ...headers.conditions } };
  if (hideVoucherNotes) {
    delete permittedHeaders.filters.voucher;
    delete permittedHeaders.filters.notes;
    delete permittedHeaders.conditions.voucher;
    delete permittedHeaders.conditions.notes;
    if (permittedHeaders.sort?.field === "voucher" || permittedHeaders.sort?.field === "notes")
      delete permittedHeaders.sort;
  }
  const filtered = applyLoadedColumnHeaders(
    searchFiltered,
    permittedHeaders,
    stockTransferValues,
    stockTransferKinds
  ) as StockTransferRow[];

  const openVoucher = (voucherId: number) => {
    setLocation(`/daybook?voucherId=${voucherId}`);
  };

  const startEdit = (t: StockTransferRow) => {
    setEditingTransfer(t);
    setEditNotes(t.notes ?? "");
  };

  const saveNotes = () => {
    if (!editingTransfer) return;
    updateNotesMutation.mutate({ transferId: editingTransfer.transferId, notes: editNotes });
  };

  const formatVoucherDate = (d: string) => {
    try {
      return formatDate(d);
    } catch {
      return d;
    }
  };

  const totalValue = transfers.reduce((s, t) => s + (t.totalAmount || 0), 0);
  const pendingCount = transfers.filter((t) => !t.inventoryApplied).length;
  return {
    refetch,
    isError,
    editNotes,
    editingTransfer,
    filtered,
    formatAmount,
    formatVoucherDate,
    hasActiveFilters,
    hideVoucherNotes,
    isLoading,
    openVoucher,
    pendingCount,
    period,
    recordChanges,
    resetFilters,
    saveNotes,
    search,
    selectedCompany,
    setEditNotes,
    setEditingTransfer,
    setFilter,
    startEdit,
    totalValue,
    transfers,
    searchFiltered,
    headerFilters: stockTransferContract.encode(permittedHeaders) ?? "",
    setHeaderFilters,
    updateNotesMutation,
  };
}

function useUpdateNotesMutation(
  toast: ReturnType<typeof useToast>["toast"],
  setEditingTransfer: React.Dispatch<React.SetStateAction<StockTransferRow | null>>
) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  return useMutation({
    mutationFn: async ({ transferId, notes }: { transferId: number; notes: string }) => {
      const res = await apiRequest("PATCH", `/api/stock-transfers/${transferId}`, { notes });
      await throwIfResNotOk(res);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: mt("sales-tools-hub.notesUpdated") });
      void invalidateErpDataFamilies(queryClient, ["/api/stock-transfers/list"]);
      setEditingTransfer(null);
    },
    onError: saveErrorToast(toast, { title: mt("sales-tools-hub.failedToUpdateNotes") }),
  });
}

export function StockTransfersDialogSection({
  editNotes,
  editingTransfer,
  formatAmount,
  formatVoucherDate,
  saveNotes,
  setEditNotes,
  setEditingTransfer,
  updateNotesMutation,
}: Pick<
  ReturnType<typeof useStockTransfersState>,
  | "editNotes"
  | "editingTransfer"
  | "formatAmount"
  | "formatVoucherDate"
  | "saveNotes"
  | "setEditNotes"
  | "setEditingTransfer"
  | "updateNotesMutation"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(salesToolsHubCatalog);
  return (
    <Dialog
      open={!!editingTransfer}
      onOpenChange={(open) => {
        if (!open) setEditingTransfer(null);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mtNode("sales-tools-hub.transferNotes", { voucherNumber: editingTransfer?.voucherNumber })}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-1">
          {editingTransfer && (
            <div className="rounded-lg border bg-muted/40 px-3 py-2.5 space-y-1">
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <span>{editingTransfer.sourceLocationName}</span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 rtl:-scale-x-100" />
                <span>{editingTransfer.destinationLocationName}</span>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span>{formatVoucherDate(editingTransfer.voucherDate)}</span>
                {editingTransfer.stockItemNames?.length > 0 && (
                  <>
                    <span>·</span>
                    <span className="flex items-center gap-1">
                      <Package className="h-3 w-3" />
                      {mtNode("sales-tools-hub.items3", { count: editingTransfer.stockItemNames.length })}
                    </span>
                  </>
                )}
                <span>·</span>
                <span>{formatAmount(editingTransfer.totalAmount)}</span>
              </div>
            </div>
          )}
          <TransferNotesField editNotes={editNotes} setEditNotes={setEditNotes} />
        </div>
        <ErpFormActions layout="dialog" className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setEditingTransfer(null)}
            disabled={updateNotesMutation.isPending}
            data-testid="button-cancel-edit"
          >
            <X className="h-4 w-4 me-2" />
            {mt("sales-tools-hub.cancel")}
          </Button>
          <ErpPendingButton
            onClick={saveNotes}
            pending={updateNotesMutation.isPending}
            pendingLabel={mt("sales-tools-hub.saving")}
            data-testid="button-save-notes"
          >
            <Save className="h-4 w-4 me-2" />
            {mt("sales-tools-hub.save")}
          </ErpPendingButton>
        </ErpFormActions>
      </DialogContent>
    </Dialog>
  );
}

function TransferNotesField({
  editNotes,
  setEditNotes,
}: {
  editNotes: string;
  setEditNotes: Dispatch<SetStateAction<string>>;
}) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  return (
    <ErpField id="transfer-notes" label={mt("sales-tools-hub.notes")}>
      {(control) => (
        <Textarea
          {...control}
          value={editNotes}
          onChange={(e) => setEditNotes(e.target.value)}
          placeholder={mt("sales-tools-hub.transferNotes2")}
          className="min-h-28 resize-none"
          data-testid="input-edit-notes"
        />
      )}
    </ErpField>
  );
}
