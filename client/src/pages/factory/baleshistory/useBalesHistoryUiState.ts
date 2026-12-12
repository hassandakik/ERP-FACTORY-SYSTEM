import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useBalesHistoryDataModel.ts
import { getErrorDetails } from "@shared/errorUtils";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import type { LabelData } from "@/lib/labelHtml";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import type { WeightEditBale } from "@/components/BaleWeightEditDialog";
import { useBalesHistoryDateKeyboard } from "./pagePolicies";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useBalesHistoryPage } from "./useBalesHistoryPage";
import type { BaleRow } from "./useBalesHistoryModelTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
const useView = scopedHistoryViewState("factory-bale-history");

export function useBalesHistoryUiState() {
  const { selectedCompany } = useCompany();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const recordChanges = useExistingRecordChangeAccess();
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [exportLoading, setExportLoading] = useState(false);
  const { colors: designColors } = useLabelDesignColors();

  const [searchTerm, setSearchTerm] = useView("searchTerm", "");
  const [batchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useView("statusFilter", "all");
  const [dateFilter, setDateFilter] = useView("dateFilter", () => toIsoLocalDate(new Date()));
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  const [editingNameId, setEditingNameId] = useState<number | null>(null);
  const [editingNameValue, setEditingNameValue] = useState("");
  const [designPickerOpen, setDesignPickerOpen] = useState(false);
  const [pendingReprintLabels, setPendingReprintLabels] = useState<LabelData[] | null>(null);
  const [repackConfirm, setRepackConfirm] = useState<BaleRow | null>(null);
  const [returnToStockBale, setReturnToStockBale] = useState<BaleRow | null>(null);
  const [expandedGroups, setExpandedGroups] = useView("expandedGroups", new Set<string>());
  const nameInputRef = useRef<HTMLInputElement>(null);
  const reimportFileRef = useRef<HTMLInputElement>(null);
  const namesFileRef = useRef<HTMLInputElement>(null);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [supervisorUsername, setSupervisorUsername] = useState("");
  const [supervisorPassword, setSupervisorPassword] = useState("");
  const [removalReason, setRemovalReason] = useState("");
  const [authError, setAuthError] = useState("");
  const [importingNames, setImportingNames] = useState(false);
  const [reimporting, setReimporting] = useState(false);
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [weightEditBale, setWeightEditBale] = useState<WeightEditBale | null>(null);

  useBalesHistoryDateKeyboard(setDateFilter);

  // Never reuse previous-company selected bale IDs or pending edits.
  useEffect(() => {
    setSelectedIds(new Set());
    setReturnToStockBale(null);
    setWeightEditBale(null);
    setDeleteConfirm(null);
    setEditingNameId(null);
  }, [selectedCompany?.id]);

  const handleExport = async () => {
    setExportLoading(true);
    try {
      const params = new URLSearchParams();
      if (exportFrom) params.set("from", exportFrom);
      if (exportTo) params.set("to", exportTo);
      const url = `/api/factory/bales/stock-register.xlsx${params.toString() ? `?${params}` : ""}`;
      await downloadFromUrl(url, {
        fileName: exportFileName("stock register", "xlsx", { from: exportFrom, to: exportTo }),
        preferLocalFileName: true,
      });
      setShowExportDialog(false);
    } catch (err) {
      toast({ title: "Export failed", description: getErrorDetails(err).message, variant: "destructive" });
    } finally {
      setExportLoading(false);
    }
  };

  const { data: factoryAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  // View Only / Create Only company roles never change existing bales: the page
  // hides repack and delete (fullAccess-gated) and ignores rename, weight edit
  // and bulk-selection gestures. The server refuses the same writes.
  const scopedAccess =
    selectedCompany?.id && factoryAccess?.companyId === selectedCompany.id && factoryAccess.hasFactoryAccess === true
      ? factoryAccess
      : undefined;
  const myAccess = scopedAccess && !recordChanges.allowed ? { ...scopedAccess, fullAccess: false } : scopedAccess;

  const { balesResponse, isLoading, currentPage, setCurrentPage } = useBalesHistoryPage(
    selectedCompany?.id,
    dateFilter,
    statusFilter,
    batchFilter,
    searchTerm
  );
  return {
    selectedCompany,
    wrapAdminAction,
    AdminDialog,
    recordChanges,
    showExportDialog,
    setShowExportDialog,
    exportFrom,
    setExportFrom,
    exportTo,
    setExportTo,
    exportLoading,
    designColors,
    searchTerm,
    setSearchTerm,
    batchFilter,
    statusFilter,
    setStatusFilter,
    dateFilter,
    setDateFilter,
    currentPage,
    setCurrentPage,
    deleteConfirm,
    setDeleteConfirm,
    selectedIds,
    setSelectedIds,
    bulkStatus,
    setBulkStatus,
    editingNameId,
    setEditingNameId,
    editingNameValue,
    setEditingNameValue,
    designPickerOpen,
    setDesignPickerOpen,
    pendingReprintLabels,
    setPendingReprintLabels,
    repackConfirm,
    setRepackConfirm,
    returnToStockBale,
    setReturnToStockBale,
    expandedGroups,
    setExpandedGroups,
    nameInputRef,
    reimportFileRef,
    namesFileRef,
    removeDialogOpen,
    setRemoveDialogOpen,
    supervisorUsername,
    setSupervisorUsername,
    supervisorPassword,
    setSupervisorPassword,
    removalReason,
    setRemovalReason,
    authError,
    setAuthError,
    importingNames,
    setImportingNames,
    reimporting,
    setReimporting,
    toast,
    modeApiRequest,
    weightEditBale,
    setWeightEditBale,
    handleExport,
    myAccess,
    balesResponse,
    isLoading,
  };
}
