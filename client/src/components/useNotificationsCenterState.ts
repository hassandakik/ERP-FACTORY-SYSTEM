// Extracted from ./NotificationsCenter.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { intercompanyApprovalMessage, parseIntercompanyApproval } from "@/lib/intercompanyApproval";
import { dismissIntercompanyRequestsInBatches } from "@/lib/bulkDismissIntercompanyRequests";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { liveCountQueryPolicy, stableReferenceQueryPolicy } from "@/lib/queryPolicies";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/lib/moneyDisplay";
import type { NotificationItem, ICRequest, LedgerAccount, TabId } from "./useNotificationsCenterStateTypes";

// ── Types ─────────────────────────────────────────────────────────────────────

// ── Constants ─────────────────────────────────────────────────────────────────

export const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "loading", label: "Loading" },
  { id: "invoice", label: "Invoice" },
  { id: "intercompany", label: "Intercompany" },
  { id: "erp", label: "ERP" },
  { id: "factory", label: "Factory" },
];

export const EVENT_META: Record<string, { label: string; className: string }> = {
  LOADING_STARTED: { label: "Loading", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  LOADING_FINALIZED: { label: "Loading", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  INVOICE_PENDING: { label: "Invoice", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  INVOICE_FINALIZED: { label: "Invoice", className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50" },
  INTERCOMPANY_REQUEST: { label: "Intercompany", className: "bg-purple-500/15 text-purple-600 border-purple-300/50" },
  FACTORY_CONTAINER_OFFLOADED: {
    label: "Offload",
    className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50",
  },
  FACTORY_PAYROLL_GENERATED: {
    label: "Payroll",
    className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50",
  },
  FACTORY_BALES_FINALIZED: {
    label: "Production",
    className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50",
  },
  FACTORY_MIX_BATCH_CREATED: { label: "Production", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  FACTORY_MIX_BATCH_COMPLETED: {
    label: "Production",
    className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50",
  },
  FACTORY_DISPATCH_TRIP_CREATED: { label: "Dispatch", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  FACTORY_DISPATCH_TRIP_CLOSED: {
    label: "Dispatch",
    className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50",
  },
  FACTORY_DISPATCH_TRIP_REOPENED: {
    label: "Dispatch",
    className: "bg-amber-500/15 text-amber-600 border-amber-300/50",
  },
  FACTORY_DISPATCH_TRIP_POSTED: {
    label: "Dispatch",
    className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50",
  },
  FACTORY_DISPATCH_TRIP_REVERSED: {
    label: "Dispatch",
    className: "bg-amber-500/15 text-amber-600 border-amber-300/50",
  },
  FACTORY_ATTENDANCE_UPDATED: { label: "Attendance", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_FX_REVALUATION_POSTED: { label: "FX Revaluation", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_INTERCOMPANY_PAYMENT_POSTED: {
    label: "Intercompany",
    className: "bg-purple-500/15 text-purple-600 border-purple-300/50",
  },
  ERP_VOUCHER_UPDATED: { label: "Voucher", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_VOUCHER_DELETED: { label: "Voucher", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_PAYMENT_POSTED: { label: "Payment", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_RECEIPT_POSTED: { label: "Receipt", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_INVOICE_OVERDUE: { label: "Overdue", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_RECONCILIATION_ISSUE: {
    label: "Reconciliation",
    className: "bg-amber-500/15 text-amber-600 border-amber-300/50",
  },
  ERP_VOUCHER_CREATED: { label: "Voucher", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_VOUCHER_POSTED: { label: "Voucher", className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50" },
  ERP_CREDIT_NOTE_CREATED: { label: "Credit Note", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_CREDIT_NOTE_UPDATED: { label: "Credit Note", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_STOCK_ADJUSTMENT_CREATED: { label: "Inventory", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_STOCK_ADJUSTMENT_UPDATED: { label: "Inventory", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  ERP_PURCHASE_ORDER_IMPORTED: { label: "Purchasing", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_PURCHASE_ORDER_UPDATED: { label: "Purchasing", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_PURCHASE_ORDER_DELETED: { label: "Purchasing", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_CREATED: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_SEEN: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_START: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_FINALIZE: { label: "Ticket", className: "bg-emerald-500/15 text-emerald-600 border-emerald-300/50" },
  TICKET_REOPEN: { label: "Ticket", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
  TICKET_COMMENT: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_ATTACHMENT: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_OVERDUE: { label: "Overdue", className: "bg-amber-500/15 text-amber-600 border-amber-300/50" },
};

export function getNavPath(item: NotificationItem, isFactory: boolean): string | null {
  if (item.entityType === "support_ticket" && item.entityId && item.entityId > 0) {
    return `${isFactory ? "/factory/tickets" : "/tickets"}?ticketId=${item.entityId}`;
  }
  switch (item.eventType) {
    case "ERP_VOUCHER_UPDATED":
    case "ERP_VOUCHER_DELETED":
    case "ERP_PAYMENT_POSTED":
    case "ERP_RECEIPT_POSTED":
    case "ERP_INVOICE_OVERDUE":
    case "ERP_RECONCILIATION_ISSUE":
    case "ERP_FX_REVALUATION_POSTED":
    case "ERP_INTERCOMPANY_PAYMENT_POSTED":
    case "ERP_VOUCHER_CREATED":
    case "ERP_VOUCHER_POSTED":
    case "ERP_CREDIT_NOTE_CREATED":
    case "ERP_CREDIT_NOTE_UPDATED":
    case "ERP_STOCK_ADJUSTMENT_CREATED":
    case "ERP_STOCK_ADJUSTMENT_UPDATED":
    case "ERP_PURCHASE_ORDER_UPDATED":
    case "ERP_PURCHASE_ORDER_DELETED":
    case "ERP_PURCHASE_ORDER_IMPORTED":
      return "/daybook";
    case "FACTORY_PAYROLL_GENERATED":
      return "/factory/worker-payroll";
    case "FACTORY_CONTAINER_OFFLOADED":
    case "FACTORY_BALES_FINALIZED":
    case "FACTORY_MIX_BATCH_CREATED":
    case "FACTORY_MIX_BATCH_COMPLETED":
      return "/factory/raw-stock";
    case "FACTORY_DISPATCH_TRIP_CREATED":
    case "FACTORY_DISPATCH_TRIP_CLOSED":
    case "FACTORY_DISPATCH_TRIP_REOPENED":
    case "FACTORY_DISPATCH_TRIP_POSTED":
    case "FACTORY_DISPATCH_TRIP_REVERSED":
      return "/factory/invoicing";
    case "FACTORY_ATTENDANCE_UPDATED":
      return "/factory/workers";
    case "LOADING_STARTED":
      return "/factory/sales/loadings";
    case "LOADING_FINALIZED":
      return "/factory/invoicing";
    case "INVOICE_PENDING":
      return "/factory/invoicing";
    case "INVOICE_FINALIZED":
      return "/factory/invoicing";
    default:
      return null;
  }
}

export function formatAmount(amount: string) {
  const n = parseFloat(amount);
  const decimals = Number.isInteger(n) ? 0 : 2;
  return formatUsd(n, decimals);
}

export function useNotificationsCenterState() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTabState] = useState<TabId>("all");
  const [history, setHistoryState] = useState(false);
  const [pageState, setPageState] = useState<{ companyId: typeof companyId; cursors: (number | null)[] }>({
    companyId,
    cursors: [null],
  });
  const cursors = pageState.companyId === companyId ? pageState.cursors : [null];
  const beforeId = cursors[cursors.length - 1];
  const resetPage = () => setPageState({ companyId, cursors: [null] });
  const setActiveTab = (tab: TabId) => {
    setActiveTabState(tab);
    resetPage();
  };
  const setHistory = (value: boolean) => {
    setHistoryState(value);
    resetPage();
  };

  useEffect(() => {
    const showPushInbox = (eventCompanyId: number | null) => {
      if (eventCompanyId && companyId !== eventCompanyId) {
        toast({
          title: "Notification from another company",
          description: "Switch to that company to view its notifications.",
        });
        return;
      }
      setActiveTabState("all");
      setHistoryState(true);
      setPageState({ companyId, cursors: [null] });
      setOpen(true);
      void queryClient.invalidateQueries({ queryKey: companyQueryKey("/api/notifications", companyId) });
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== "DAKZO_PUSH_OPEN") return;
      showPushInbox(typeof event.data.companyId === "number" ? event.data.companyId : null);
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    const query = new URL(window.location.href);
    if (query.searchParams.has("dakzoNotification")) {
      const companyHint = Number(query.searchParams.get("dakzoCompany"));
      query.searchParams.delete("dakzoNotification");
      query.searchParams.delete("dakzoCompany");
      window.history.replaceState(window.history.state, "", query.pathname + query.search + query.hash);
      showPushInbox(Number.isSafeInteger(companyHint) && companyHint > 0 ? companyHint : null);
    }
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, [companyId, queryClient, toast]);

  // Intercompany approve/dismiss state
  const [approveReq, setApproveReq] = useState<ICRequest | null>(null);
  const [dismissReq, setDismissReq] = useState<ICRequest | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [dismissNote, setDismissNote] = useState("");
  const [confirmBulkDismiss, setConfirmBulkDismiss] = useState(false);

  // ── Unread count (scoped to current company) ──────────────────────────────────
  const { data: unreadData } = useQuery<{ count: number }>({
    queryKey: companyQueryKey("/api/notifications/unread-count", companyId),
    queryFn: async () => {
      const r = await fetch("/api/notifications/unread-count", { credentials: "include" });
      return r.ok ? r.json() : { count: 0 };
    },
    ...liveCountQueryPolicy(60_000),
    enabled: !!companyId,
  });

  const { data: icCountData } = useQuery<{ count: number }>({
    queryKey: companyQueryKey("/api/intercompany-requests/pending-count", companyId),
    queryFn: async () => {
      const r = await fetch("/api/intercompany-requests/pending-count", { credentials: "include" });
      return r.ok ? r.json() : { count: 0 };
    },
    ...liveCountQueryPolicy(60_000),
    enabled: !!companyId,
  });

  const totalBadge = (unreadData?.count ?? 0) + (icCountData?.count ?? 0);

  // ── Notifications list — unread or history, scoped to current company ─────────
  const typeParam = activeTab === "all" || activeTab === "intercompany" ? undefined : activeTab;

  const pageSize = 30;
  const qKey = companyQueryKey("/api/notifications", companyId, activeTab, history, beforeId);
  const {
    data: notificationRows = [],
    isLoading: notifLoading,
    isError: notifError,
    refetch: retryNotifications,
  } = useQuery<NotificationItem[]>({
    queryKey: qKey,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ unread: String(!history), history: "true", limit: String(pageSize + 1) });
      if (typeParam) params.set("type", typeParam);
      if (beforeId != null) params.set("beforeId", String(beforeId));
      const r = await fetch(`/api/notifications?${params}`, { credentials: "include", signal });
      if (!r.ok) throw new Error("Unable to load notifications");
      return r.json();
    },
    ...liveCountQueryPolicy(60_000),
    enabled: open && activeTab !== "intercompany" && !!companyId,
  });

  const notifList = notificationRows.slice(0, pageSize);
  const hasNextPage = notificationRows.length > pageSize;
  const hasPreviousPage = cursors.length > 1;
  const nextPage = () => {
    const last = notifList[notifList.length - 1];
    if (hasNextPage && last) setPageState({ companyId, cursors: [...cursors, last.id] });
  };
  const previousPage = () => {
    if (hasPreviousPage) setPageState({ companyId, cursors: cursors.slice(0, -1) });
  };

  // ── IC requests ───────────────────────────────────────────────────────────────
  const { data: icRequests = [], isLoading: icLoading } = useQuery<ICRequest[]>({
    queryKey: companyQueryKey("/api/intercompany-requests", companyId, "pending"),
    queryFn: async () => {
      const r = await fetch("/api/intercompany-requests?status=pending", { credentials: "include" });
      return r.ok ? r.json() : [];
    },
    ...liveCountQueryPolicy(60_000),
    enabled: open && activeTab === "intercompany" && !!companyId,
  });

  // Dest accounts for IC approve dialog
  const { data: destAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyQueryKey("/api/ledger-accounts", approveReq?.destCompanyId),
    queryFn: async () => {
      if (!approveReq?.destCompanyId) return [];
      const r = await fetch(`/api/ledger-accounts?companyId=${approveReq.destCompanyId}`, { credentials: "include" });
      return r.ok ? r.json() : [];
    },
    ...stableReferenceQueryPolicy,
    enabled: !!approveReq?.destCompanyId,
  });

  // ── Mutations ─────────────────────────────────────────────────────────────────
  const invalidateNotifs = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/notifications"], refetchType: "active" });
    queryClient.invalidateQueries({ queryKey: ["/api/notifications/unread-count"], refetchType: "active" });
  };

  const markReadMutation = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/notifications/${id}/read`, {}),
    onSuccess: () => invalidateNotifs(),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/notifications/read-all", {}),
    onSuccess: () => {
      invalidateNotifs();
      toast({ title: "All notifications marked as read" });
    },
  });

  const invalidateIC = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/intercompany-requests"], refetchType: "active" });
    queryClient.invalidateQueries({ queryKey: ["/api/intercompany-requests/pending-count"], refetchType: "active" });
  };

  const approveMutation = useMutation({
    mutationFn: async ({ id, destLedgerAccountId }: { id: number; destLedgerAccountId: number }) => {
      const response = await apiRequest("POST", `/api/intercompany-requests/${id}/approve`, { destLedgerAccountId });
      return parseIntercompanyApproval(await response.json());
    },
    onSuccess: (result) => {
      toast({ title: "Approved", description: intercompanyApprovalMessage(result) });
      invalidateIC();
      setApproveReq(null);
      setSelectedAccountId("");
    },
    onError: (err: ClientErrorLike) =>
      toast({ title: "Approval failed", description: err.message, variant: "destructive" }),
  });

  const dismissMutation = useMutation({
    mutationFn: ({ id, note }: { id: number; note: string }) =>
      apiRequest("POST", `/api/intercompany-requests/${id}/dismiss`, { note }),
    onSuccess: () => {
      toast({ title: "Dismissed" });
      invalidateIC();
      setDismissReq(null);
      setDismissNote("");
    },
    onError: (err: ClientErrorLike) =>
      toast({ title: "Dismiss failed", description: err.message, variant: "destructive" }),
  });

  // Reuse the existing, individually authorized dismissal endpoint. Each request
  // is claimed only while pending; no source or destination vouchers are changed.
  const dismissAllICMutation = useMutation({
    mutationFn: (ids: number[]) =>
      dismissIntercompanyRequestsInBatches(ids, (id) =>
        apiRequest("POST", `/api/intercompany-requests/${id}/dismiss`, {
          note: "Bulk dismissed from notification center",
        })
      ),
    onSuccess: ({ dismissed, failed }) => {
      setConfirmBulkDismiss(false);
      invalidateIC();
      toast({
        title: failed ? "Some requests could not be dismissed" : "Intercompany requests dismissed",
        description: failed
          ? `${dismissed} dismissed; ${failed} could not be dismissed. Refresh and review remaining requests.`
          : `${dismissed} pending request${dismissed === 1 ? "" : "s"} dismissed.`,
        variant: failed ? "destructive" : "default",
      });
    },
    onError: (err: ClientErrorLike) => {
      invalidateIC();
      toast({ title: "Dismiss all failed", description: err.message, variant: "destructive" });
    },
  });

  // ── Notification item click ───────────────────────────────────────────────────
  const handleNotifClick = (item: NotificationItem) => {
    if (!item.isRead) markReadMutation.mutate(item.id);
    const path = getNavPath(
      item,
      selectedCompany?.companyType === "factory" || selectedCompany?.companyType === "factory_v2"
    );
    if (path) {
      setOpen(false);
      navigate(path);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  const showNotifEmpty = !notifLoading && !notifError && notifList.length === 0 && activeTab !== "intercompany";
  const unreadInView = notifList.filter((item) => !item.isRead).length;
  return {
    activeTab,
    history,
    setHistory,
    notifError,
    retryNotifications,
    hasNextPage,
    hasPreviousPage,
    nextPage,
    previousPage,
    approveMutation,
    approveReq,
    confirmBulkDismiss,
    destAccounts,
    dismissAllICMutation,
    dismissMutation,
    dismissNote,
    dismissReq,
    handleNotifClick,
    icCountData,
    icLoading,
    icRequests,
    markAllReadMutation,
    markReadMutation,
    navigate,
    notifList,
    notifLoading,
    open,
    selectedAccountId,
    selectedCompany,
    setActiveTab,
    setApproveReq,
    setConfirmBulkDismiss,
    setDismissNote,
    setDismissReq,
    setOpen,
    setSelectedAccountId,
    showNotifEmpty,
    totalBadge,
    unreadData,
    unreadInView,
  };
}
