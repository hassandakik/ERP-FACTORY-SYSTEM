import { formatUsd } from "@/lib/moneyDisplay";
import type { NotificationItem, TabId } from "./useNotificationsCenterStateTypes";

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
