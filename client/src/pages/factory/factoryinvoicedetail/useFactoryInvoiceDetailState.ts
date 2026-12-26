import type { RequestDelegate } from "@/lib/factoryApiHelpers";
// Extracted from ./useFactoryInvoiceDetailModel.tsx to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { getApiRequest } from "@/lib/factoryApi";
import { useLocation, useRoute } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { invalidateCustomerBalances, keyStartsWith, queryClient } from "@/lib/queryClient";
import { useRef, useState } from "react";
import type { OrderDetail } from "./types";
import { useFactoryInvoiceDetailLookups } from "./useFactoryInvoiceDetailLookups";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFactoryInvoiceDetailState() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { selectedCompany } = useCompany();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  // Every mutation below changes this existing invoice/loading.
  const recordChanges = useExistingRecordChangeAccess();
  const assertCanChange = () => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  };
  const [editingArticleCode, setEditingArticleCode] = useState<string | null>(null);
  const [editingChargeLedger, setEditingChargeLedger] = useState<number | null>(null);
  const [editingChargeAmount, setEditingChargeAmount] = useState<number | null>(null);
  const [chargeAmountInput, setChargeAmountInput] = useState("");
  const [showAddCharge, setShowAddCharge] = useState(false);
  const [newChargeName, setNewChargeName] = useState("");
  const [newChargeAmount, setNewChargeAmount] = useState("");
  const [newChargeType, setNewChargeType] = useState("FREIGHT");
  const [newChargeLedgerId, setNewChargeLedgerId] = useState<string>("");
  const [editValue, setEditValue] = useState("");
  const [revertDialogOpen, setRevertDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [baleRefArticle, setBaleRefArticle] = useState<{ code: string; name: string } | null>(null);
  const [exchangeBale, setExchangeBale] = useState<{ orderBaleId: number; reference: string } | null>(null);
  const [removeBaleState, setRemoveBaleState] = useState<{ orderBaleId: number; reference: string } | null>(null);
  const [showProformaDialog, setShowProformaDialog] = useState(false);
  const [selectedProformaId, setSelectedProformaId] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);
  const fromAnalytics = buildFromAnalytics();
  useEscapeToParent(fromAnalytics ? "/factory/analytics" : "/factory/invoicing?tab=invoices");
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [, params] = useRoute("/factory/sales/invoices/:id");

  const orderId = params?.id ? parseInt(params.id) : null;

  const { data: order, isLoading } = useQuery<OrderDetail>({
    queryKey: companyQueryKey(API.factory.customerOrders.path, selectedCompany?.id, orderId, selectedCompany?.role),
    placeholderData: () => undefined,
    queryFn: async () => {
      const res = await fetch(`/api/factory/customer-orders/${orderId}`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    enabled: !!orderId && Boolean(selectedCompany?.id),
  });

  const { data: ledgerAccounts = [] } = useInvoiceDetails(selectedCompany);

  const invalidateChargeQueries = () => {
    void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
    void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.daybook.path) });
    invalidateCustomerBalances(order?.customerId);
  };

  const deleteChargeMutation = useMutation({
    mutationFn: async (chargeId: number) => {
      assertCanChange();
      if (!orderId) throw new Error(t("factory-sales.invoiceNotFound"));
      const res = await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}/charges/${chargeId}`);
      return res.json();
    },
    onSuccess: (_, chargeId) => {
      invalidateChargeQueries();
      if (editingChargeAmount === chargeId) {
        setEditingChargeAmount(null);
        setChargeAmountInput("");
      }
      if (editingChargeLedger === chargeId) setEditingChargeLedger(null);
      toast({ title: t("factory-sales.chargeDeleted"), description: t("factory-sales.invoiceTotalsAndAccounting") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.deleteFailed") }),
  });

  const updateChargeLedgerMutation = useMutation({
    mutationFn: createUpdateChargeLedgerRequest({ assertCanChange, modeApiRequest, orderId }),
    onSuccess: () => {
      invalidateChargeQueries();
      setEditingChargeLedger(null);
      toast({ title: t("factory-sales.ledgerAccountUpdated") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.updateFailed") }),
  });

  const addChargeMutation = useMutation({
    mutationFn: async ({
      name,
      amount,
      chargeType,
      ledgerAccountId,
    }: {
      name: string;
      amount: number;
      chargeType: string;
      ledgerAccountId: number | null;
    }) => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/charges`, {
        name,
        amount,
        chargeType,
        ledgerAccountId,
      });
      return res.json();
    },
    onSuccess: (data) => {
      invalidateChargeQueries();
      setShowAddCharge(false);
      setNewChargeName("");
      setNewChargeAmount("");
      setNewChargeType("FREIGHT");
      setNewChargeLedgerId("");
      if (data?.warning) {
        toast({ title: t("factory-sales.chargeAddedLedgerEntry"), description: data.warning, variant: "destructive" });
      } else {
        toast({ title: t("factory-sales.chargeAdded"), description: t("factory-sales.accountingVoucherPosted") });
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });

  const relinkVouchersMutation = useMutation({
    mutationFn: async () => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/charges/relink-vouchers`, {});
      return res.json();
    },
    onSuccess: (data) => {
      invalidateChargeQueries();
      toast({
        title: data.linked > 0 ? t("factory-sales.ledgerEntriesCreated") : t("factory-sales.nothingToRelink"),
        description: data.message,
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.linkingFailed") }),
  });

  const updateChargeAmountMutation = useMutation({
    mutationFn: async ({ chargeId, amount }: { chargeId: number; amount: number }) => {
      assertCanChange();
      const res = await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/charges/${chargeId}`, {
        amount,
      });
      return res.json();
    },
    onSuccess: () => {
      invalidateChargeQueries();
      setEditingChargeAmount(null);
      setChargeAmountInput("");
      toast({ title: t("factory-sales.chargeAmountUpdated") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.updateFailed") }),
  });

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const { data: me } = useQuery<{ role: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(me?.role, "system.developer");

  const { proformas, selectedProforma, dispatchBatch } = useFactoryInvoiceDetailLookups({
    order,
    showProformaDialog,
    selectedProformaId,
  });

  const accessReady = myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true;
  const hideExportSelling =
    !accessReady ||
    myAccess?.hideAllCosts === true ||
    myAccess?.hiddenCostFields.includes("hide_export_selling_price") === true;
  const isAdmin = accessReady && myAccess?.fullAccess === true;
  return {
    addChargeMutation,
    assertCanChange,
    baleRefArticle,
    chargeAmountInput,
    deleteDialogOpen,
    deleteChargeMutation,
    dispatchBatch,
    editValue,
    editingArticleCode,
    editingChargeAmount,
    editingChargeLedger,
    exchangeBale,
    formatDisplayDate,
    hideExportSelling,
    inputRef,
    isAdmin,
    isDeveloper,
    isLoading,
    ledgerAccounts,
    modeApiRequest,
    navigate,
    newChargeAmount,
    newChargeLedgerId,
    newChargeName,
    newChargeType,
    order,
    orderId,
    proformas,
    recordChanges,
    relinkVouchersMutation,
    removeBaleState,
    revertDialogOpen,
    selectedProforma,
    selectedProformaId,
    setBaleRefArticle,
    setChargeAmountInput,
    setDeleteDialogOpen,
    setEditValue,
    setEditingArticleCode,
    setEditingChargeAmount,
    setEditingChargeLedger,
    setExchangeBale,
    setNewChargeAmount,
    setNewChargeLedgerId,
    setNewChargeName,
    setNewChargeType,
    setRemoveBaleState,
    setRevertDialogOpen,
    setSelectedProformaId,
    setShowAddCharge,
    setShowProformaDialog,
    showAddCharge,
    showProformaDialog,
    toast,
    updateChargeAmountMutation,
    updateChargeLedgerMutation,
  };
}

function useInvoiceDetails(selectedCompany: ReturnType<typeof useCompany>["selectedCompany"]) {
  return useQuery<{ id: number; name: string; code: string }[]>({
    queryKey: companyQueryKey("/api/ledger-accounts?includeHidden=true", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });
}

function buildFromAnalytics() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("from") === "analytics";
}

function createUpdateChargeLedgerRequest({
  assertCanChange,
  modeApiRequest,
  orderId,
}: {
  assertCanChange: () => void;
  modeApiRequest: RequestDelegate;
  orderId: number | null;
}) {
  return async ({ chargeId, ledgerAccountId }: { chargeId: number; ledgerAccountId: number | null }) => {
    assertCanChange();
    const res = await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/charges/${chargeId}`, {
      ledgerAccountId,
    });
    return res.json();
  };
}
