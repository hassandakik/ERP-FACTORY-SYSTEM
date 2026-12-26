// Extracted from ./useFactoryPendingInvoiceVerifyModel.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { defined } from "@shared/defined";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useLocation, useParams } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useEffect, useRef, useState } from "react";
import type { FinalizePreview, OrderDetail, VerificationSummary } from "./types";
import { useFactoryPendingInvoiceVerifyReviewMutations } from "./useFactoryPendingInvoiceVerifyReviewMutations";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

type MasterProforma = {
  name: string;
  lines: Array<{ articleCode: string; productName: string; quantity: number; pricePerBale: string }>;
};

async function fetchMasterProforma(orderDetail: OrderDetail | undefined): Promise<MasterProforma> {
  const response = await fetch(
    `/api/factory/customer-proformas/${defined(orderDetail, "order detail").proformaIdUsed}`,
    {
      credentials: "include",
    }
  );
  if (!response.ok) throw new Error(factorySalesText("factory-sales.couldNotLoadThe"));
  return response.json();
}

export function useFactoryPendingInvoiceVerifyFormState() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { toast } = useToast();
  const [, navigate] = useLocation();
  useEscapeToParent("/factory/invoicing?tab=invoices");
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const params = useParams<{ id: string }>();
  const orderId = params.id;

  const [containerNumber, setContainerNumber] = useState("");
  const [shippingCompany, setShippingCompany] = useState("");
  const [containerNotes, setContainerNotes] = useState("");
  const [bookingInfo, setBookingInfo] = useState("");
  const [destination, setDestination] = useState("");
  const initializedOrderId = useRef<number | null>(null);
  const lastFetchedBookingInfo = useRef("");

  const [chargeName, setChargeName] = useState("");
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeType, setChargeType] = useState("FREIGHT");
  const [chargeLedgerAccountId, setChargeLedgerAccountId] = useState<string>("");
  const [chargeAccountOpen, setChargeAccountOpen] = useState(false);

  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showReturnDialog, setShowReturnDialog] = useState(false);
  const [showFinalizePreview, setShowFinalizePreview] = useState(false);
  const [finalizePreview, setFinalizePreview] = useState<FinalizePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showPriceWarning, setShowPriceWarning] = useState(false);
  const [unpricedItems, setUnpricedItems] = useState<string[]>([]);
  const [pendingFinalizeData, setPendingFinalizeData] = useState<FinalizePreview | null>(null);
  const [showFixBalesDialog, setShowFixBalesDialog] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(toIsoLocalDate(new Date()));

  const [showProformaDialog, setShowProformaDialog] = useState(false);
  const [showViewProformaDialog, setShowViewProformaDialog] = useState(false);
  const [selectedProformaId, setSelectedProformaId] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<Set<string>>(new Set());
  const [showRecoverDialog, setShowRecoverDialog] = useState(false);
  const [recoverInput, setRecoverInput] = useState("");
  const [recoverTab, setRecoverTab] = useState<"auto" | "manual">("auto");

  const { data: verification, isLoading: verificationLoading } = useQuery<VerificationSummary>({
    queryKey: [API.factory.customerOrders.path, orderId, "verification"],
    queryFn: async () => {
      const res = await fetch(`/api/factory/customer-orders/${orderId}/verification-summary`, {
        credentials: "include",
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody.message || t("factory-sales.serverErrorOnVerification", { status: String(res.status) })
        );
      }
      return res.json();
    },
    enabled: !!orderId,
    // Re-check the current proforma when returning from editing its items.
    refetchOnMount: "always",
  });

  const { data: orderDetail, isLoading: orderLoading } = useQuery<OrderDetail>({
    queryKey: [API.factory.customerOrders.path, orderId],
    queryFn: async () => {
      const res = await fetch(`/api/factory/customer-orders/${orderId}`, { credentials: "include" });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || t("factory-sales.serverErrorOnOrder", { status: String(res.status) }));
      }
      return res.json();
    },
    enabled: !!orderId,
  });

  const { data: currentUser } = useQuery<{ role?: string }>({
    queryKey: [API.auth.me.path],
    retry: false,
  });
  const isAdminOrOwner = hasRolePermission(currentUser?.role, "company.privileged");
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");

  const { data: ledgerAccounts = [] } = useQuery<{ id: number; name: string; code: string; accountType: string }[]>({
    // Charges must be posted to individual ledgers, not group headers or parent accounts.
    queryKey: ["/api/ledger-accounts?profile=voucher-picker"],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  type ProformaPriceLine = {
    articleCode: string;
    pricePerBale: string;
    pricingMode?: string | null;
    pricePerKg?: string | null;
    weightPerBaleKg?: string | null;
  };
  type ProformaSummary = { id: number; name: string; lineCount: number; lines?: ProformaPriceLine[] };

  const { data: proformas = [] } = useQuery<ProformaSummary[]>({
    queryKey: ["/api/factory/customer-proformas", orderDetail?.customerId, "summary"],
    queryFn: async () => {
      if (!orderDetail?.customerId) return [];
      const proformaSummaryUrl = `/api/factory/customer-proformas?customerId=${orderDetail.customerId}&profile=summary`;
      const res = await fetch(proformaSummaryUrl, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-sales.failedToFetchProformas"));
      return res.json();
    },
    enabled: !!orderDetail?.customerId && (showProformaDialog || showViewProformaDialog),
    staleTime: 5 * 60_000,
  });

  const { data: selectedProforma } = useQuery<ProformaSummary>({
    queryKey: ["/api/factory/customer-proformas", selectedProformaId, "detail"],
    queryFn: createQueryFn({ selectedProformaId }),
    enabled: showProformaDialog && !!selectedProformaId,
    staleTime: 60_000,
  });

  // Read the actual reusable master separately: the verification summary
  // intentionally includes container-only supplements, but "View Proforma"
  // must never present those supplements as edits to the master.
  const { data: viewedMasterProforma } = useQuery<MasterProforma>({
    queryKey: ["/api/factory/customer-proformas", orderDetail?.proformaIdUsed, "master-view"],
    queryFn: () => fetchMasterProforma(orderDetail),
    enabled: showViewProformaDialog && !!orderDetail?.proformaIdUsed,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!orderDetail) return;

    const savedBookingInfo = orderDetail.bookingInfo ?? "";
    if (initializedOrderId.current !== orderDetail.id) {
      // The router can reuse this component for a different order.
      setContainerNumber(orderDetail.containerNumber || "");
      setShippingCompany(orderDetail.shippingCompany || "");
      setContainerNotes(orderDetail.containerNotes || "");
      setBookingInfo(savedBookingInfo);
      setDestination(orderDetail.destination || "");
      initializedOrderId.current = orderDetail.id;
    } else if (savedBookingInfo !== lastFetchedBookingInfo.current) {
      // Refresh stale detail data without replacing unsaved local edits.
      const previousSaved = lastFetchedBookingInfo.current;
      setBookingInfo((current) => (current === previousSaved ? savedBookingInfo : current));
    }
    lastFetchedBookingInfo.current = savedBookingInfo;
  }, [orderDetail]);

  const { verifyMutation, returnToLoadingMutation, assignContainerMutation } =
    useFactoryPendingInvoiceVerifyReviewMutations({ modeApiRequest, navigate, orderId, toast });
  return {
    assignContainerMutation,
    bookingInfo,
    chargeAccountOpen,
    chargeAmount,
    chargeLedgerAccountId,
    chargeName,
    chargeType,
    containerNotes,
    containerNumber,
    currentUser,
    destination,
    finalizePreview,
    invoiceDate,
    isAdminOrOwner,
    isDeveloper,
    ledgerAccounts,
    modeApiRequest,
    navigate,
    orderDetail,
    orderId,
    orderLoading,
    pendingFinalizeData,
    previewLoading,
    proformas,
    recoverInput,
    recoverTab,
    returnToLoadingMutation,
    selectedProforma,
    selectedProformaId,
    setBookingInfo,
    setChargeAccountOpen,
    setChargeAmount,
    setChargeLedgerAccountId,
    setChargeName,
    setChargeType,
    setContainerNotes,
    setContainerNumber,
    setDestination,
    setFinalizePreview,
    setInvoiceDate,
    setPendingFinalizeData,
    setPreviewLoading,
    setRecoverInput,
    setRecoverTab,
    setSelectedProformaId,
    setShippingCompany,
    setShowApproveDialog,
    setShowFinalizePreview,
    setShowFixBalesDialog,
    setShowPriceWarning,
    setShowProformaDialog,
    setShowRecoverDialog,
    setShowReturnDialog,
    setShowViewProformaDialog,
    setStatusFilter,
    setUnpricedItems,
    shippingCompany,
    showApproveDialog,
    showFinalizePreview,
    showFixBalesDialog,
    showPriceWarning,
    showProformaDialog,
    showRecoverDialog,
    showReturnDialog,
    showViewProformaDialog,
    statusFilter,
    toast,
    unpricedItems,
    verification,
    verificationLoading,
    verifyMutation,
    viewedMasterProforma,
  };
}

export function useFactoryPendingInvoiceVerifyAddCharge({
  modeApiRequest,
  orderId,
  setChargeAmount,
  setChargeLedgerAccountId,
  setChargeName,
}: Pick<
  Awaited<ReturnType<typeof useFactoryPendingInvoiceVerifyFormState>>,
  "modeApiRequest" | "orderId" | "setChargeAmount" | "setChargeLedgerAccountId" | "setChargeName"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const addChargeMutation = useSaveAction({
    mutationFn: async (data: { name: string; amount: number; chargeType: string; ledgerAccountId?: number }) => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/charges`, data);
    },
    invalidate: [[API.factory.customerOrders.path, orderId]],
    success: factorySalesText("factory-sales.chargeAdded"),
    onSaved: () => {
      setChargeName("");
      setChargeLedgerAccountId("");
      setChargeAmount("");
    },
    errorTitle: t("factory-sales.saveFailed"),
  });
  return { addChargeMutation };
}

function createQueryFn({ selectedProformaId }: { selectedProformaId: string }) {
  return async () => {
    const res = await fetch(`/api/factory/customer-proformas/${selectedProformaId}`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error(res.statusText || String(res.status));
    return res.json();
  };
}
