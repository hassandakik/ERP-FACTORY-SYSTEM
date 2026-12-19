// Extracted from ./ProductionRawStock.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useRef } from "react";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useAppMode } from "@/contexts/AppModeContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { getApiRequest } from "@/lib/factoryApi";
import type { EditableMixBatch } from "@/components/editMixBatchSources";
import { type RawStockRow } from "./RawStockTable";
import { type MixBatchPrintRow, type MixBatchRow } from "./MixBatchList";
import type { MixBatchSupplierCategory } from "./mixBatchCategoryTargets";
import type {
  OffloadContainer,
  OffloadLedgerAccount,
  OffloadPayload,
  OffloadSupplierOption,
} from "./offloadDialogTypes";
import { type StockAdjustmentPayload } from "./StockAdjustmentDialog";
import { type DeductStockPayload } from "./DeductStockDialog";
import { type AddToBatchSource } from "./AddToBatchDialog";
import { API } from "@/lib/api/endpoints";

interface AddToBatchPayload {
  batchId: number;
  supplierId: number;
  weightKg: string;
}

export function useProductionRawStockData() {
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const { language } = useApplicationLanguage();
  const modeApiRequest = getApiRequest(appMode);

  const [offloadDialogOpen, setOffloadDialogOpen] = useState(false);
  const [fixedPlannerOpen, setFixedPlannerOpen] = useState(false);
  const [categoriesDialogOpen, setCategoriesDialogOpen] = useState(false);
  const [adjustDialogOpen, setAdjustDialogOpen] = useState(false);
  const [deductDialogOpen, setDeductDialogOpen] = useState(false);
  const [addToBatchOpen, setAddToBatchOpen] = useState(false);
  const [createMixBatchOpen, setCreateMixBatchOpen] = useState(false);
  const [editBatch, setEditBatch] = useState<EditableMixBatch | null>(null);

  const [adjustingRow, setAdjustingRow] = useState<RawStockRow | null>(null);
  const [adjIsNewMaterial, setAdjIsNewMaterial] = useState(false);
  const [deductingRow, setDeductingRow] = useState<RawStockRow | null>(null);
  const [addToBatchSource, setAddToBatchSource] = useState<AddToBatchSource | null>(null);
  const [mixBatchDate, setMixBatchDate] = useState(() => new Date().toISOString().substring(0, 10));

  const mixBatchPrintRef = useRef<HTMLDivElement>(null);

  const {
    data: rawStock,
    isFetching: rawStockLoading,
    isError: rawStockError,
  } = useQuery<RawStockRow[]>({
    queryKey: [API.factory.rawStock.path],
  });

  const { data: mixBatches, isLoading: mixBatchesLoading } = useQuery<MixBatchRow[]>({
    queryKey: [API.factory.mixBatches.path],
  });

  const {
    data: factorySuppliers = [],
    isFetching: suppliersLoading,
    isError: suppliersError,
  } = useQuery<OffloadSupplierOption[]>({
    queryKey: [API.factory.suppliers.path],
  });

  const { data: ledgerAccounts = [] } = useQuery<OffloadLedgerAccount[]>({
    queryKey: companyQueryKey(API.ledgerAccounts.picker.path, selectedCompany?.id),
    enabled: !!selectedCompany?.id && offloadDialogOpen,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: availableContainersRaw = [] } = useQuery<OffloadContainer[]>({
    queryKey: ["/api/factory/raw-stock/available-containers"],
  });
  const availableContainers = availableContainersRaw.filter((c) => c.status !== "PARTIALLY_RECEIVED");

  const { data: mixBatchesByDate = [], isLoading: mixBatchesByDateLoading } = useQuery<MixBatchPrintRow[]>({
    queryKey: [`/api/factory/mix-batches-by-date?date=${encodeURIComponent(mixBatchDate)}`],
    enabled: !!mixBatchDate,
  });

  const {
    data: reportCategories = [],
    isLoading: reportCategoriesLoading,
    isError: reportCategoriesError,
  } = useQuery<MixBatchSupplierCategory[]>({
    queryKey: ["/api/factory/supplier-categories"],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const {
    data: fixedProductionPlan,
    isLoading: fixedProductionPlanLoading,
    isError: fixedProductionPlanError,
  } = useQuery<{ allocations20t: Record<string, number>; revision: number; locked: boolean }>({
    queryKey: ["/api/factory/raw-stock/fixed-production-planner"],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const reportAllocations =
    fixedProductionPlan && fixedProductionPlan.revision > 0 ? fixedProductionPlan.allocations20t : null;
  const reportLoading =
    mixBatchesByDateLoading ||
    reportCategoriesLoading ||
    suppliersLoading ||
    fixedProductionPlanLoading ||
    reportCategoriesError ||
    suppliersError ||
    fixedProductionPlanError;

  const offloadMutation = useMutation({
    mutationFn: async (data: OffloadPayload) => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/offload", data);
      if (!res.ok) throw new Error((await res.json()).message || "Failed to offload");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/available-containers"] });
      setOffloadDialogOpen(false);
      toast({ title: "Offloaded", description: "Container offloaded successfully." });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: "Offload Failed",
        description: error?.message || "Could not offload container. Please check your inputs and try again.",
        variant: "destructive",
      });
    },
  });

  const createAdjustmentMutation = useMutation({
    mutationFn: async (payload: StockAdjustmentPayload) => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/adjustment", payload);
      if (!res.ok) throw new Error((await res.json()).message || "Failed to save adjustment");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      setAdjustDialogOpen(false);
      toast({ title: "Saved", description: "Stock adjustment recorded." });
    },
  });

  const deductReceivedMutation = useMutation({
    mutationFn: async (payload: DeductStockPayload) => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/deduct-received", payload);
      if (!res.ok) throw new Error((await res.json()).message || "Failed to deduct");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      setDeductDialogOpen(false);
      toast({ title: "Deducted", description: "Stock deducted successfully." });
    },
  });

  const addToBatchMutation = useMutation({
    mutationFn: async (data: AddToBatchPayload) => {
      const res = await modeApiRequest("POST", `/api/factory/mix-batches/${data.batchId}/top-up`, {
        supplierSources: [{ supplierId: data.supplierId, weightKg: data.weightKg }],
      });
      if (!res.ok) throw new Error((await res.json()).message || "Failed to add to batch");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      setAddToBatchOpen(false);
      toast({ title: "Added", description: "Added to batch successfully." });
    },
  });

  const deleteMixBatchMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await modeApiRequest("DELETE", `/api/factory/mix-batches/${id}`);
      if (!res.ok) throw new Error((await res.json()).message || "Failed to delete batch");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      toast({ title: "Deleted", description: "Mix batch deleted." });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });
  return {
    wrapAdminAction,
    AdminDialog,
    formatDisplayDate,
    toast,
    recordChanges,
    language,
    modeApiRequest,
    offloadDialogOpen,
    setOffloadDialogOpen,
    fixedPlannerOpen,
    setFixedPlannerOpen,
    categoriesDialogOpen,
    setCategoriesDialogOpen,
    adjustDialogOpen,
    setAdjustDialogOpen,
    deductDialogOpen,
    setDeductDialogOpen,
    addToBatchOpen,
    setAddToBatchOpen,
    createMixBatchOpen,
    setCreateMixBatchOpen,
    editBatch,
    setEditBatch,
    adjustingRow,
    setAdjustingRow,
    adjIsNewMaterial,
    setAdjIsNewMaterial,
    deductingRow,
    setDeductingRow,
    addToBatchSource,
    setAddToBatchSource,
    mixBatchDate,
    setMixBatchDate,
    mixBatchPrintRef,
    rawStock,
    rawStockLoading,
    rawStockError,
    mixBatches,
    mixBatchesLoading,
    factorySuppliers,
    suppliersLoading,
    suppliersError,
    ledgerAccounts,
    availableContainers,
    mixBatchesByDate,
    mixBatchesByDateLoading,
    reportCategories,
    reportAllocations,
    reportLoading,
    offloadMutation,
    createAdjustmentMutation,
    deductReceivedMutation,
    addToBatchMutation,
    deleteMixBatchMutation,
  };
}
