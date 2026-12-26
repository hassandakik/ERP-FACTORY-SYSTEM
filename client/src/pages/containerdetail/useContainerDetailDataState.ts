// Extracted from ./useContainerDetailModel.tsx: container queries, price import and dialog state.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useParams, useLocation } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { Supplier, Customer, ContainerSale } from "@shared/schema";
import type { ledgerAccounts as ledgerAccountsTable } from "@shared/schema";
import type { ContainerDetailData, SpContainerDetailResponse } from "../containers/types";
import { importContainerPriceFile } from "./containerDetailExports";
import { exportNoCostPdf } from "@/lib/containerNoCostPdf";
import { getErrorDetails } from "@shared/errorUtils";
import type { ContainerPriceImportPreviewRow } from "./useContainerDetailModel";
import { API } from "@/lib/api/endpoints";
import { containersText } from "@/i18n/catalog/containers";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useContainerDetailDataState(
  idProp: {
    idProp: { id?: string; forceErp?: boolean }["id"];
    forceErp: { id?: string; forceErp?: boolean }["forceErp"];
  }["idProp"],
  forceErp: {
    idProp: { id?: string; forceErp?: boolean }["id"];
    forceErp: { id?: string; forceErp?: boolean }["forceErp"];
  }["forceErp"]
) {
  const { formatDisplayDate } = useDateFormat();
  const params = useParams();
  const containerId = idProp ?? params.id;
  const [showOffloadDialog, setShowOffloadDialog] = useState(false);
  const [showSellDialog, setShowSellDialog] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<(() => void) | null>(null);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [, setLocation] = useLocation();
  useEscapeToParent();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const companyId = selectedCompany?.id;
  // forceErp: when an SP company opens an ERP-sourced container, treat it as a regular ERP container
  const isSupplierPartner = forceErp ? false : selectedCompany?.companyType === "supplier_partner";

  // Check for auto-print query parameter
  const handlePrint = useCallback(async () => {
    if (isSupplierPartner) {
      window.print();
      return;
    }
    if (!containerId) {
      toast({
        title: containersText("containers.pdfExportFailed"),
        description: containersText("containers.containerIdIsMissing"),
        variant: "destructive",
      });
      return;
    }
    await printNoCostPdf(containerId, toast);
  }, [containerId, isSupplierPartner, toast]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("print") !== "true") return;
    const timer = window.setTimeout(() => {
      // Consume the one-shot print only when it starts; cleanup/navigation must not print an abandoned page.
      if (window.location.href !== url.href) return;
      url.searchParams.delete("print");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      void handlePrint();
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [handlePrint]);

  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");

  const {
    data: containerData,
    isLoading,
    error: containerError,
    refetch: retryContainer,
  } = useQuery<ContainerDetailData>({
    queryKey: [`/api/containers/${containerId}`],
    enabled: !!containerId && !isSupplierPartner,
  });

  const { data: spContainerData, isLoading: spDetailLoading } = useQuery<SpContainerDetailResponse>({
    queryKey: [`/api/sp/containers/${containerId}`],
    queryFn: () => apiRequest("GET", `/api/sp/containers/${containerId}`).then((r) => r.json()),
    enabled: !!containerId && isSupplierPartner,
  });

  const [showSpOffloadDialog, setShowSpOffloadDialog] = useState(false);

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: [API.suppliers.list.path],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: [API.customers.list.path, companyId],
    enabled: !!companyId,
  });

  const { data: allLedgerAccounts = [] } = useQuery<(typeof ledgerAccountsTable.$inferSelect)[]>({
    queryKey: [API.ledgerAccounts.list.path, companyId],
    enabled: !!companyId,
  });

  // Filter for income accounts only for commission dropdown
  const incomeAccounts = allLedgerAccounts.filter((account) => account.accountType === "Income");

  const { data: containerSales = [] } = useQuery<ContainerSale[]>({
    queryKey: ["/api/container-sales", companyId],
    enabled: !!companyId,
  });

  const containerSale = containerSales.find((sale: ContainerSale) => sale.containerId === parseInt(containerId ?? ""));

  const [showPriceImportDialog, setShowPriceImportDialog] = useState(false);
  const [priceImportPreview, setPriceImportPreview] = useState<ContainerPriceImportPreviewRow[] | null>(null);
  const [priceImportParsing, setPriceImportParsing] = useState(false);
  const [priceImportError, setPriceImportError] = useState<string | null>(null);
  const priceImportFileRef = useRef<HTMLInputElement>(null);

  const pricePreviewMutation = useMutation({
    mutationFn: async (rows: { barcode: string; price: string }[]) => {
      const res = await apiRequest("POST", `/api/containers/${containerId}/price-import/preview`, { rows });
      return res.json();
    },
    onSuccess: (data) => setPriceImportPreview(data.preview || []),
    onError: saveErrorToast(toast, { title: containersText("containers.previewFailed") }),
  });

  const priceApplyMutation = useMutation({
    mutationFn: async (rows: { lineItemIds: number[]; newRate: number }[]) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/containers/${containerId}/price-import/apply`, { rows });
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: containersText("containers.pricesUpdated"),
        description: containersText("containers.lineItemSUpdated", { updated: data.updated }),
      });
      setShowPriceImportDialog(false);
      setPriceImportPreview(null);
      setPriceImportError(null);
      void queryClient.invalidateQueries({ queryKey: [`/api/containers/${containerId}`] });
    },
    onError: saveErrorToast(toast, { title: containersText("containers.applyFailed") }),
  });

  const handlePriceImportFile = async (file: File) => {
    return await importContainerPriceFile({
      setPriceImportError,
      setPriceImportPreview,
      setPriceImportParsing,
      file,
      pricePreviewMutation,
    });
  };

  return {
    formatDisplayDate,
    containerId,
    showOffloadDialog,
    setShowOffloadDialog,
    showSellDialog,
    setShowSellDialog,
    pendingDelete,
    setPendingDelete,
    toast,
    recordChanges,
    setLocation,
    selectedCompany,
    formatAmount,
    isSupplierPartner,
    handlePrint,
    isDeveloper,
    containerData,
    isLoading,
    containerError,
    retryContainer,
    spContainerData,
    spDetailLoading,
    showSpOffloadDialog,
    setShowSpOffloadDialog,
    suppliers,
    customers,
    incomeAccounts,
    containerSale,
    showPriceImportDialog,
    setShowPriceImportDialog,
    priceImportPreview,
    setPriceImportPreview,
    priceImportParsing,
    priceImportError,
    setPriceImportError,
    priceImportFileRef,
    pricePreviewMutation,
    priceApplyMutation,
    handlePriceImportFile,
  };
}

async function printNoCostPdf(containerId: string, toast: ReturnType<typeof useToast>["toast"]) {
  try {
    // Use the route's actual ID rather than relying on a global print hook
    // or the layout's print CSS (the Properties layout hides its app shell).
    await exportNoCostPdf(containerId);
  } catch (error) {
    toast({
      title: containersText("containers.pdfExportFailed"),
      description: getErrorDetails(error).message,
      variant: "destructive",
    });
  }
}
