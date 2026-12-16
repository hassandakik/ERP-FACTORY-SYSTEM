// Extracted from ./useContainerDetailDataModel.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ClientErrorLike } from "@/lib/clientError";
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
import {
  containerDocuments as containerDocumentsTable,
  containerDocumentTypes as containerDocumentTypesTable,
  containerFreight as containerFreightTable,
  ledgerAccounts as ledgerAccountsTable,
} from "@shared/schema";
import type { ContainerDetailData, SpContainerDetailResponse } from "../containers/types";
import { importContainerPriceFile } from "./containerDetailExports";
import { exportNoCostPdf } from "@/lib/containerNoCostPdf";
import { getErrorDetails } from "@shared/errorUtils";
import type { ContainerPriceImportPreviewRow } from "./useContainerDetailModel";
import { API } from "@/lib/api/endpoints";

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
      toast({ title: "PDF export failed", description: "Container ID is missing.", variant: "destructive" });
      return;
    }
    try {
      // Use the route's actual ID rather than relying on a global print hook
      // or the layout's print CSS (the Properties layout hides its app shell).
      await exportNoCostPdf(containerId);
    } catch (error) {
      toast({ title: "PDF export failed", description: getErrorDetails(error).message, variant: "destructive" });
    }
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
    queryFn: () => fetch(`/api/sp/containers/${containerId}`, { credentials: "include" }).then((r) => r.json()),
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

  const { data: docsData } = useQuery<{
    documents: (typeof containerDocumentsTable.$inferSelect & { isGhost: boolean })[];
    docTypes: (typeof containerDocumentTypesTable.$inferSelect)[];
    completeness: { total: number; uploaded: number; complete: boolean };
  }>({
    queryKey: [API.factory.containers.path, containerId, "documents"],
    queryFn: async () => {
      const res = await fetch(`/api/factory/containers/${containerId}/documents`);
      if (!res.ok) throw new Error("Failed to load documents");
      return res.json();
    },
    enabled: !!containerId,
  });

  useQuery<
    (typeof containerFreightTable.$inferSelect & {
      payments?: unknown[];
      totalPaid?: number;
      computedStatus?: string;
    })[]
  >({
    queryKey: [API.factory.containers.path, containerId, "freight"],
    queryFn: async () => {
      const res = await fetch(`/api/factory/containers/${containerId}/freight`);
      if (!res.ok) throw new Error("Failed to load freight");
      return res.json();
    },
    enabled: !!containerId,
  });

  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [showFreightDialog, setShowFreightDialog] = useState(false);
  const [showPaymentDialog, setShowPaymentDialog] = useState<number | null>(null);
  const [uploadDocTypeId, setUploadDocTypeId] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    onSuccess: (data) => {
      setPriceImportPreview(data.preview || []);
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Preview failed", description: e.message, variant: "destructive" });
    },
  });

  const priceApplyMutation = useMutation({
    mutationFn: async (rows: { lineItemIds: number[]; newRate: number }[]) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/containers/${containerId}/price-import/apply`, { rows });
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: "Prices updated", description: `${data.updated} line item(s) updated successfully.` });
      setShowPriceImportDialog(false);
      setPriceImportPreview(null);
      setPriceImportError(null);
      void queryClient.invalidateQueries({ queryKey: [`/api/containers/${containerId}`] });
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Apply failed", description: e.message, variant: "destructive" });
    },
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

  const uploadDocMutation = useUploadDocMutation(
    recordChanges,
    containerId,
    setShowUploadDialog,
    setUploadDocTypeId,
    setUploadFile,
    toast
  );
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
    docsData,
    showUploadDialog,
    setShowUploadDialog,
    showFreightDialog,
    setShowFreightDialog,
    showPaymentDialog,
    setShowPaymentDialog,
    uploadDocTypeId,
    setUploadDocTypeId,
    uploadFile,
    setUploadFile,
    fileInputRef,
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
    uploadDocMutation,
  };
}

function useUploadDocMutation(
  recordChanges: import("@/hooks/useExistingRecordChangeAccess").ExistingRecordChangeAccess,
  containerId: string | undefined,
  setShowUploadDialog: React.Dispatch<React.SetStateAction<boolean>>,
  setUploadDocTypeId: React.Dispatch<React.SetStateAction<string>>,
  setUploadFile: React.Dispatch<React.SetStateAction<File | null>>,
  toast: ReturnType<typeof useToast>["toast"]
) {
  return useMutation({
    mutationFn: async ({ docTypeId, file }: { docTypeId: number; file: File }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const formData = new FormData();
      formData.append("file", file);
      formData.append("docTypeId", String(docTypeId));
      const res = await fetch(`/api/factory/containers/${containerId}/documents`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path, containerId, "documents"] });
      void queryClient.invalidateQueries({ queryKey: [`/api/containers/${containerId}`] });
      setShowUploadDialog(false);
      setUploadDocTypeId("");
      setUploadFile(null);
      toast({ title: "Document uploaded" });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Upload failed", description: e.message, variant: "destructive" }),
  });
}
