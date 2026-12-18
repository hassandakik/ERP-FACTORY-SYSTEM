// Extracted from ./useFactoryProformasDataModel.ts
import { useQueries, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { keyStartsWith, queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { factoryRecordChangeAccess } from "../invoice-detail-bilingual/factoryRecordChangeAccess";
import type { CatalogStockItem, Customer, Proforma, ProformaLine } from "./types";
import { API } from "@/lib/api/endpoints";

export function useFactoryProformasUiState() {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const { formatAmount } = useCurrencyContext();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [, navigate] = useLocation();
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("customerId") || "";
  });
  const [expandedProformaIds, setExpandedProformaIds] = useState<Set<number>>(() => {
    const params = new URLSearchParams(window.location.search);
    const ep = params.get("expandProformaId");
    return ep ? new Set([parseInt(ep, 10)]) : new Set();
  });
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newProformaName, setNewProformaName] = useState("");
  const [newDestination, setNewDestination] = useState("");
  const [isAddLineOpen, setIsAddLineOpen] = useState(false);
  const [addLineProformaId, setAddLineProformaId] = useState<number | null>(null);
  const [newLine, setNewLine] = useState({ articleCode: "", productName: "", quantity: "", pricePerBale: "" });
  const [editingLine, setEditingLine] = useState<ProformaLine | null>(null);
  const [editLineValues, setEditLineValues] = useState(emptyLineValues);
  const [pendingDelete, setPendingDelete] = useState<(() => void) | null>(null);
  const [inlineQtyLineId, setInlineQtyLineId] = useState<number | null>(null);
  const [inlineQtyValue, setInlineQtyValue] = useState<string>("");
  const [renamingProforma, setRenamingProforma] = useState<Proforma | null>(null);
  const [destinationProforma, setDestinationProforma] = useState<Proforma | null>(null);
  const [destinationValue, setDestinationValue] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [addLineMode, setAddLineMode] = useState<"manual" | "catalog">("catalog");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogSelectedItem, setCatalogSelectedItem] = useState<CatalogStockItem | null>(null);
  const [createLoadingProforma, setCreateLoadingProforma] = useState<Proforma | null>(null);
  const [createLoadingLocationId, setCreateLoadingLocationId] = useState<string>("");
  const [transferProforma, setTransferProforma] = useState<Proforma | null>(null);
  const [transferTargetCustomerId, setTransferTargetCustomerId] = useState<string>("");
  const [showInactive, setShowInactive] = useState(false);
  const [proformaSearch, setProformaSearch] = useState("");

  // Excel import state
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  const [excelImportName, setExcelImportName] = useState("");
  const [excelImportDestination, setExcelImportDestination] = useState("");
  const [excelImportLines, setExcelImportLines] = useState<
    { articleCode: string; productName: string; quantity: string; pricePerBale: string }[]
  >([]);
  const [excelImportErrors, setExcelImportErrors] = useState<string[]>([]);
  const [excelImportLoading, setExcelImportLoading] = useState(false);
  const excelFileInputRef = useRef<HTMLInputElement>(null);

  const customerId = selectedCustomerId ? parseInt(selectedCustomerId) : null;

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  // Cost visibility is fail-closed until the chosen-company access response arrives.
  const accessReady = Boolean(myAccess && myAccess.companyId === selectedCompany?.id && myAccess.hasFactoryAccess);
  const hideProformaPrice =
    !accessReady ||
    myAccess?.hideAllCosts === true ||
    myAccess?.hiddenCostFields?.includes("hide_proforma_price") === true;

  const { data: currentUser } = useQuery<{ role: string }>({ queryKey: [API.auth.me.path] });
  // View Only and Create Only company roles never change existing proformas.
  const recordChanges = factoryRecordChangeAccess(selectedCompany?.role);
  const canEdit = recordChanges.allowed && ["Admin", "Owner", "Developer"].includes(currentUser?.role || "");

  const { data: customers = [], isLoading: customersLoading } = useQuery<Customer[]>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id),
  });

  // Phase 3: list cards use a genuinely compact summary contract. Individual
  // line arrays are fetched only for cards the user explicitly expands.
  const { data: proformas = [], isLoading: proformasLoading } = useQuery<Proforma[]>({
    queryKey: companyQueryKey(
      `/api/factory/customer-proformas?customerId=${customerId}&profile=summary`,
      selectedCompany?.id,
      customerId,
      selectedCompany?.role ?? null
    ),
    placeholderData: () => undefined,
    queryFn: async () => {
      if (!customerId) return [];
      const response = await modeApiRequest(
        "GET",
        `/api/factory/customer-proformas?customerId=${customerId}&profile=summary`
      );
      if (!response.ok) throw new Error("Failed to load proformas");
      return response.json();
    },
    enabled: !!customerId && Boolean(selectedCompany?.id),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const expandedProformaIdList = Array.from(expandedProformaIds).sort((a, b) => a - b);
  const expandedProformaQueries = useQueries({
    queries: expandedProformaIdList.map((proformaId) => ({
      queryKey: companyQueryKey(
        "/api/factory/customer-proformas",
        selectedCompany?.id,
        proformaId,
        selectedCompany?.role ?? null
      ),
      placeholderData: () => undefined,
      queryFn: async () => {
        const response = await modeApiRequest("GET", `/api/factory/customer-proformas/${proformaId}`);
        if (!response.ok) throw new Error("Failed to load proforma items");
        return response.json() as Promise<Proforma>;
      },
      enabled: Boolean(selectedCompany?.id),
      staleTime: 5 * 60_000,
      gcTime: 15 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
    })),
  });
  const expandedProformaStateById = buildExpandedProformaStateById();
  expandedProformaIdList.forEach((proformaId, index) => {
    const query = expandedProformaQueries[index];
    expandedProformaStateById.set(proformaId, {
      data: query?.data as Proforma | undefined,
      isLoading: query?.isLoading ?? false,
      isError: query?.isError ?? false,
      refetch: () => query?.refetch(),
    });
  });

  const invalidateCustomerProformas = () =>
    queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customer-proformas") });

  // Phase 4: opening/expanding a proforma no longer downloads the ERP stock
  // catalog. The add-item dialog is the only consumer, and it only needs the
  // identity profile (id/code/name/uom).
  const { data: allStockItems = [] } = useQuery<CatalogStockItem[]>({
    queryKey: ["/api/stock-items/light?profile=identity", selectedCompany?.id],
    enabled: isAddLineOpen && !!selectedCompany?.id,
    staleTime: 30 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });
  return {
    selectedCompany,
    toast,
    formatAmount,
    modeApiRequest,
    navigate,
    selectedCustomerId,
    setSelectedCustomerId,
    expandedProformaIds,
    setExpandedProformaIds,
    isCreateOpen,
    setIsCreateOpen,
    newProformaName,
    setNewProformaName,
    newDestination,
    setNewDestination,
    isAddLineOpen,
    setIsAddLineOpen,
    addLineProformaId,
    setAddLineProformaId,
    newLine,
    setNewLine,
    editingLine,
    setEditingLine,
    editLineValues,
    setEditLineValues,
    pendingDelete,
    setPendingDelete,
    inlineQtyLineId,
    setInlineQtyLineId,
    inlineQtyValue,
    setInlineQtyValue,
    renamingProforma,
    setRenamingProforma,
    destinationProforma,
    setDestinationProforma,
    destinationValue,
    setDestinationValue,
    renameValue,
    setRenameValue,
    addLineMode,
    setAddLineMode,
    catalogSearch,
    setCatalogSearch,
    catalogSelectedItem,
    setCatalogSelectedItem,
    createLoadingProforma,
    setCreateLoadingProforma,
    createLoadingLocationId,
    setCreateLoadingLocationId,
    transferProforma,
    setTransferProforma,
    transferTargetCustomerId,
    setTransferTargetCustomerId,
    showInactive,
    setShowInactive,
    proformaSearch,
    setProformaSearch,
    isExcelImportOpen,
    setIsExcelImportOpen,
    excelImportName,
    setExcelImportName,
    excelImportDestination,
    setExcelImportDestination,
    excelImportLines,
    setExcelImportLines,
    excelImportErrors,
    setExcelImportErrors,
    excelImportLoading,
    setExcelImportLoading,
    excelFileInputRef,
    customerId,
    hideProformaPrice,
    recordChanges,
    canEdit,
    customers,
    customersLoading,
    proformas,
    proformasLoading,
    expandedProformaStateById,
    invalidateCustomerProformas,
    allStockItems,
  };
}

function buildExpandedProformaStateById() {
  return new Map<number, { data?: Proforma; isLoading: boolean; isError: boolean; refetch: () => unknown }>();
}

function emptyLineValues() {
  return {
    productName: "",
    quantity: "",
    pricePerBale: "",
    weightPerBaleKg: "",
  };
}
