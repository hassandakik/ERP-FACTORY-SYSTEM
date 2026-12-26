// Extracted from ./FactoryInvoices.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { Badge } from "@/components/ui/badge";
import { invalidateCustomerBalances, keyStartsWith } from "@/lib/queryClient";
import type { CustomerOrder, StatusFilter } from "./types";
import {
  applyCustomGroupOrder,
  filterOrdersByStatus,
  getFactoryInvoiceDate,
  groupOrdersByCustomer,
  statusFilterCounts,
} from "./invoiceCalculations";
import type { EditableShippingField } from "./InvoiceOrderRow";
import { useFactoryInvoicesData } from "./useFactoryInvoicesData";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function useFactoryInvoicesGrouping({
  allOrders,
  customGroupOrders,
  customerFilter,
  downloadExport,
  dragIdxRef,
  formatDisplayDate,
  fromDate,
  hideMutation,
  isAdmin,
  isColumnVisible,
  modeApiRequest,
  navigate,
  recordChanges,
  searchTerm,
  setChangingCustomerOrderId,
  setCustomGroupOrders,
  setDropIdx,
  setNewCustomerId,
  shippingFieldMutation,
  showHidden,
  statusFilter,
  toDate,
  visibleOptionalColumns,
}: Pick<
  Awaited<ReturnType<typeof useFactoryInvoicesData>>,
  | "allOrders"
  | "customGroupOrders"
  | "customerFilter"
  | "downloadExport"
  | "dragIdxRef"
  | "formatDisplayDate"
  | "fromDate"
  | "hideMutation"
  | "isAdmin"
  | "isColumnVisible"
  | "modeApiRequest"
  | "navigate"
  | "recordChanges"
  | "searchTerm"
  | "setChangingCustomerOrderId"
  | "setCustomGroupOrders"
  | "setDropIdx"
  | "setNewCustomerId"
  | "shippingFieldMutation"
  | "showHidden"
  | "statusFilter"
  | "toDate"
  | "visibleOptionalColumns"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const deleteMutation = useSaveAction({
    mutationFn: async (orderId: number) => {
      const res = await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}`);
      return res.json();
    },
    invalidate: [
      { predicate: keyStartsWith(API.factory.customerOrders.path) },
      { predicate: keyStartsWith("/api/factory/stock") },
      { predicate: keyStartsWith(API.factory.bales.path) },
      { predicate: keyStartsWith("/api/factory/locations") },
    ],
    success: {
      title: t("factory-sales.loadingDeleted"),
      description: t("factory-sales.eligibleBalesReturnedTo"),
    },
    onSaved: () => invalidateCustomerBalances(),
    errorTitle: t("factory-sales.deleteFailed"),
  });

  const unfinalizeMutation = useSaveAction({
    mutationFn: async (orderId: number) => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/unfinalize`);
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: {
      title: t("factory-sales.invoiceRevertedSuccessfully"),
      description: t("factory-sales.theOriginalWorkflowStage"),
    },
    onSaved: () => invalidateCustomerBalances(),
    errorTitle: t("factory-sales.cannotRevert"),
  });

  // KPIs, tabs and table use the same search and business-date scope.
  const scopedOrders = allOrders.filter((order) => {
    const needle = searchTerm.trim().toLowerCase();
    if (
      needle &&
      ![
        order.customerName,
        order.invoiceNumber,
        String(order.id),
        order.proformaName,
        order.containerNumber,
        order.bookingInfo,
        order.agentName,
        order.destination,
      ].some((value) => (value || "").toLowerCase().includes(needle))
    )
      return false;
    const day = (getFactoryInvoiceDate(order) || "").slice(0, 10);
    if (fromDate && (!day || day < fromDate)) return false;
    if (toDate && (!day || day > toDate)) return false;
    return true;
  });
  const {
    loading: loadingCount,
    verified: verifiedCount,
    finalized: finalizedCount,
  } = statusFilterCounts(scopedOrders);
  const filteredOrders = filterOrdersByStatus(scopedOrders, statusFilter);

  const statusFilters: { key: StatusFilter; label: string; count: number }[] = [
    { key: "LOADING", label: t("factory-sales.loading2"), count: loadingCount },
    { key: "VERIFIED", label: t("factory-sales.verified"), count: verifiedCount },
    { key: "FINALIZED", label: t("factory-sales.finalized"), count: finalizedCount },
  ];

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "DRAFT":
        return <Badge variant="secondary">{t("factory-sales.draft")}</Badge>;
      case "LOADING":
        return <Badge variant="info">{t("factory-sales.loading2")}</Badge>;
      case "PENDING_VERIFICATION":
      case "VERIFIED":
        return (
          <Badge variant="outline" className="border-success-soft-border text-success-soft-foreground">
            {t("factory-sales.verified")}
          </Badge>
        );
      case "FINALIZED":
        return <Badge variant="default">{t("factory-sales.finalized")}</Badge>;
      case "CANCELLED":
        return <Badge variant="destructive">{t("factory-sales.cancelled2")}</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const handleRowClick = (order: CustomerOrder) => {
    if (order.status === "FINALIZED") {
      navigate(`/factory/sales/invoices/${order.id}`);
    } else {
      navigate(`/factory/sales/pending-invoices/${order.id}/verify`);
    }
  };

  // Customer, Actions and drag handle are always present.
  const colCount = 3 + visibleOptionalColumns;

  // Group orders by customer, preserving first-appearance order
  const customerGroups = groupOrdersByCustomer(filteredOrders);

  // Apply any custom drag-to-reorder order for the current tab/filter combo
  const groupOrderKey = `${statusFilter}__${customerFilter}__${showHidden}`;
  const orderedCustomerGroups = applyCustomGroupOrder(customerGroups, customGroupOrders.get(groupOrderKey) ?? []);

  // Drag handlers (group-level reordering)
  const handleDragStart = (idx: number) => {
    dragIdxRef.current = idx;
  };
  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDropIdx(idx);
  };
  const handleDrop = (toIdx: number) => {
    const fromIdx = dragIdxRef.current;
    if (fromIdx === null || fromIdx === toIdx) {
      dragIdxRef.current = null;
      setDropIdx(null);
      return;
    }
    const ids = orderedCustomerGroups.map((g) => g.customerId);
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    setCustomGroupOrders((prev) => new Map(prev).set(groupOrderKey, ids));
    dragIdxRef.current = null;
    setDropIdx(null);
  };
  const handleDragEnd = () => {
    dragIdxRef.current = null;
    setDropIdx(null);
  };
  // Touch alternative to dragging: Move up / Move down buttons on phones and touch screens.
  const moveGroup = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= orderedCustomerGroups.length || fromIdx === toIdx) return;
    const ids = orderedCustomerGroups.map((g) => g.customerId);
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    setCustomGroupOrders((prev) => new Map(prev).set(groupOrderKey, ids));
  };

  const orderRowContext = {
    isColumnVisible,
    formatDisplayDate,
    getStatusBadge,
    onRowClick: handleRowClick,
    onToggleHideOrder: (order: CustomerOrder) => hideMutation.mutate({ orderId: order.id, isHidden: !order.isHidden }),
    onDownload: downloadExport,
    onSaveShippingField: async (orderId: number, field: EditableShippingField, value: string) => {
      await shippingFieldMutation.mutateAsync({ orderId, field, value });
    },
    isAdmin,
    canChangeExistingRecords: recordChanges.allowed,
    unfinalizePending: unfinalizeMutation.isPending,
    onRevertOrder: (orderId: number) => unfinalizeMutation.mutate(orderId),
    onDeleteOrder: (orderId: number) => deleteMutation.mutate(orderId),
    onChangeCustomer: (orderId: number) => {
      setChangingCustomerOrderId(orderId);
      setNewCustomerId("");
    },
  };
  return {
    colCount,
    customerGroups,
    filteredOrders,
    handleDragEnd,
    handleDragOver,
    handleDragStart,
    handleDrop,
    moveGroup,
    orderRowContext,
    orderedCustomerGroups,
    scopedOrders,
    statusFilters,
  };
}
