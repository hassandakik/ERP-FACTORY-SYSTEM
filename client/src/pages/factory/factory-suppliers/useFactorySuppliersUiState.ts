// Extracted from ./useFactorySuppliersDataModel.ts
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { getQueryFn } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import type { FactorySupplier } from "@shared/schema";
import type { BulkFxPreview, StatementResponse, SupplierWithBalance } from "./factorySupplierTypes";
import {
  type BulkFxForm,
  type DueContainer,
  type FxConversionForm,
  type FxSourceType,
  type MoveContainerState,
  type OpeningBalanceEdit,
  type OpeningCommissionEdit,
  type PaymentForm,
  type SupplierFilter,
  type SupplierFormData,
} from "./useFactorySuppliersModelTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
export function useFactorySuppliersUiState() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const today = toIsoLocalDate(new Date());
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateSupplier = recordChanges.canCreate("POST", API.factory.suppliers.path);
  const canRecordSupplierPayment = recordChanges.canCreate("POST", "/api/factory/supplier-payments");
  const canRecordFxTransfer = recordChanges.canCreate("POST", "/api/factory/supplier-fx-transfers");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<FactorySupplier | null>(null);
  const [pendingDelete, setPendingDelete] = useState<(() => void) | null>(null);
  const [statementSupplierId, setStatementSupplierId] = useState<number | null>(() => {
    const id = new URLSearchParams(window.location.search).get("supplierId");
    return id ? Number(id) : null;
  });
  const [statementReturnToParent, setStatementReturnToParent] = useState(false);
  const [statDateFilter, setStatDateFilter] = useState<"all" | "today" | "yesterday" | "this_month" | "this_year">(
    "all"
  );
  const [parentViewSupplierId, setParentViewSupplierId] = useState<number | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [expandedSupplierIds, setExpandedSupplierIds] = useState<Set<number>>(new Set());
  const [createSubAccountParentId, setCreateSubAccountParentId] = useState<number | null>(null);
  const [activeFilter, setActiveFilter] = useState<SupplierFilter>("all");
  const [formData, setFormData] = useState<SupplierFormData>({
    name: "",
    contactPerson: "",
    phone: "",
    email: "",
    address: "",
    notes: "",
    parentId: null,
  });
  const [formRole, setFormRole] = useState<"broker" | "standalone" | "linked">("standalone");
  const [listIncludeOtw, setListIncludeOtw] = useState(false);
  const [moveContainerDialog, setMoveContainerDialog] = useState<MoveContainerState>({
    open: false,
    containerId: null,
    containerRef: "",
  });
  const [moveTargetSupplierId, setMoveTargetSupplierId] = useState("");
  // All directory and detail views share one OTW inclusion setting so the
  // visible amounts never differ solely because each view held a stale toggle.
  const supplierIncludeOtw = listIncludeOtw;
  const setSupplierIncludeOtw = setListIncludeOtw;
  const [collapsedStmtSections, setCollapsedStmtSections] = useState<Set<string>>(new Set(["currencyPools"]));
  const brokerIncludeOtw = listIncludeOtw;
  const setBrokerIncludeOtw = setListIncludeOtw;
  const [assignTarget, setAssignTarget] = useState<{ id: number; name: string } | null>(null);
  const [paymentDialogSupplier, setPaymentDialogSupplier] = useState<SupplierWithBalance | null>(null);
  const [paymentForm, setPaymentForm] = useState<PaymentForm>({
    supplierId: 0,
    date: today,
    amount: "",
    currencyCode: "USD",
    fxRateToUsd: "1",
    paidFromAccountId: "",
    notes: "",
    effectiveDate: "",
  });
  const [fxConversionOpen, setFxConversionOpen] = useState(false);
  const [fxSourceType, setFxSourceType] = useState<FxSourceType>("supplier");
  const [obEditSupplier, setObEditSupplier] = useState<OpeningBalanceEdit | null>(null);
  const [obEditValue, setObEditValue] = useState("");
  const [fxConversionForm, setFxConversionForm] = useState<FxConversionForm>({
    fromSupplierId: 0,
    toSupplierId: 0,
    selectedCurrency: "",
    amount: "",
    availableBalance: "",
    supplierBalance: "",
    commissionBalance: "",
    fxRateToUsd: "",
    date: today,
    notes: "",
    effectiveDate: "",
  });
  const [bulkFxOpen, setBulkFxOpen] = useState(false);
  const [bulkFxBrokerId, setBulkFxBrokerId] = useState<number | null>(null);
  const [bulkFxBrokerName, setBulkFxBrokerName] = useState("");
  const [bulkFxForm, setBulkFxForm] = useState<BulkFxForm>({
    fromCurrencyCode: "EUR",
    totalAmount: "",
    fxRateToUsd: "",
    date: today,
    notes: "",
    order: "oldest",
  });
  const [bulkFxPreview, setBulkFxPreview] = useState<BulkFxPreview | null>(null);
  const [editObComm, setEditObComm] = useState<OpeningCommissionEdit | null>(null);
  const [dueDialogSupplier, setDueDialogSupplier] = useState<{ name: string; containers: DueContainer[] } | null>(null);

  useEscapeBack(
    statementSupplierId
      ? () => {
          setStatementSupplierId(null);
          setStatementReturnToParent(false);
        }
      : parentViewSupplierId
        ? () => setParentViewSupplierId(null)
        : null,
    { priority: "layer" }
  );

  const { data: suppliers, isLoading } = useQuery<SupplierWithBalance[]>({
    queryKey: ["/api/factory/suppliers/with-balances", listIncludeOtw, companyId],
    queryFn: (context) =>
      getQueryFn<SupplierWithBalance[]>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/factory/suppliers/with-balances?includeOtw=${listIncludeOtw}`],
      }),
    enabled: !!companyId,
  });

  const {
    data: statementData,
    isLoading: statementLoading,
    isError: statementError,
  } = useQuery<StatementResponse>({
    queryKey: [API.factory.suppliers.path, statementSupplierId, "statement", supplierIncludeOtw, companyId],
    queryFn: (context) =>
      getQueryFn<StatementResponse>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/factory/suppliers/${statementSupplierId}/statement?includeOtw=${supplierIncludeOtw}`],
      }),
    enabled: !!companyId && !!statementSupplierId,
    retry: 1,
  });

  const { data: brokerOverviewStatement, isLoading: brokerOverviewLoading } = useQuery<unknown>({
    queryKey: [API.factory.suppliers.path, parentViewSupplierId, "broker-statement", brokerIncludeOtw, companyId],
    queryFn: (context) =>
      getQueryFn<unknown>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/factory/suppliers/${parentViewSupplierId}/broker-statement?includeOtw=${brokerIncludeOtw}`],
      }),
    enabled: !!companyId && !!parentViewSupplierId && !statementSupplierId,
  });
  return {
    wrapAdminAction,
    AdminDialog,
    formatDisplayDate,
    toast,
    today,
    recordChanges,
    canCreateSupplier,
    canRecordSupplierPayment,
    canRecordFxTransfer,
    createOpen,
    setCreateOpen,
    editingSupplier,
    setEditingSupplier,
    pendingDelete,
    setPendingDelete,
    statementSupplierId,
    setStatementSupplierId,
    statementReturnToParent,
    setStatementReturnToParent,
    statDateFilter,
    setStatDateFilter,
    parentViewSupplierId,
    setParentViewSupplierId,
    showInactive,
    setShowInactive,
    expandedSupplierIds,
    setExpandedSupplierIds,
    createSubAccountParentId,
    setCreateSubAccountParentId,
    activeFilter,
    setActiveFilter,
    formData,
    setFormData,
    formRole,
    setFormRole,
    listIncludeOtw,
    setListIncludeOtw,
    moveContainerDialog,
    setMoveContainerDialog,
    moveTargetSupplierId,
    setMoveTargetSupplierId,
    supplierIncludeOtw,
    setSupplierIncludeOtw,
    collapsedStmtSections,
    setCollapsedStmtSections,
    brokerIncludeOtw,
    setBrokerIncludeOtw,
    assignTarget,
    setAssignTarget,
    paymentDialogSupplier,
    setPaymentDialogSupplier,
    paymentForm,
    setPaymentForm,
    fxConversionOpen,
    setFxConversionOpen,
    fxSourceType,
    setFxSourceType,
    obEditSupplier,
    setObEditSupplier,
    obEditValue,
    setObEditValue,
    fxConversionForm,
    setFxConversionForm,
    bulkFxOpen,
    setBulkFxOpen,
    bulkFxBrokerId,
    setBulkFxBrokerId,
    bulkFxBrokerName,
    setBulkFxBrokerName,
    bulkFxForm,
    setBulkFxForm,
    bulkFxPreview,
    setBulkFxPreview,
    editObComm,
    setEditObComm,
    dueDialogSupplier,
    setDueDialogSupplier,
    suppliers,
    isLoading,
    statementData,
    statementLoading,
    statementError,
    brokerOverviewStatement,
    brokerOverviewLoading,
  };
}
