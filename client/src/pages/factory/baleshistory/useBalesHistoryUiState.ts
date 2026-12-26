import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useBalesHistoryDataModel.ts
import { getErrorDetails } from "@shared/errorUtils";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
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
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useBalesHistoryPage } from "./useBalesHistoryPage";
import type { BaleRow } from "./useBalesHistoryModelTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
const useView = scopedHistoryViewState("factory-bale-history");

export function useBalesHistoryUiState() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { selectedCompany } = useCompany();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const recordChanges = useExistingRecordChangeAccess();
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [exportLoading, setExportLoading] = useState(false);
  const { colors: designColors } = useLabelDesignColors(true);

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
  const [authError, setAuthError] = useState("");
  const [importingNames, setImportingNames] = useState(false);
  const [reimporting, setReimporting] = useState(false);
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [weightEditBale, setWeightEditBale] = useState<WeightEditBale | null>(null);

  const pageState = useBalesHistoryPage(selectedCompany?.id, dateFilter, statusFilter, batchFilter, searchTerm);

  // Never reuse previous-company (or hidden by a new column rule) selected bale IDs or pending edits.
  useEffect(() => {
    setSelectedIds(new Set());
    setReturnToStockBale(null);
    setWeightEditBale(null);
    setDeleteConfirm(null);
    setEditingNameId(null);
  }, [selectedCompany?.id, pageState.columnRules.state.query]);

  const handleExport = createHandleExport({ setExportLoading, exportFrom, exportTo, setShowExportDialog, toast, t });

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

  return {
    ...pageState,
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
  };
}

function createHandleExport({
  setExportLoading,
  exportFrom,
  exportTo,
  setShowExportDialog,
  toast,
  t,
}: {
  setExportLoading: Dispatch<SetStateAction<boolean>>;
  exportFrom: string;
  exportTo: string;
  setShowExportDialog: Dispatch<SetStateAction<boolean>>;
  toast: ReturnType<typeof useToast>["toast"];
  t: typeof factoryStockText;
}) {
  return async () => {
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
      toast({
        title: t("factory-stock.exportFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setExportLoading(false);
    }
  };
}
