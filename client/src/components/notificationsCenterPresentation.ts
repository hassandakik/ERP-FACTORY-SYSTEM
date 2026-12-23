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
  FACTORY_IGNORE_PROFORMA_APPROVAL: {
    label: "Ignore Proforma",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  LOADING_STARTED: { label: "Loading", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  LOADING_FINALIZED: { label: "Loading", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  INVOICE_PENDING: {
    label: "Invoice",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  INVOICE_FINALIZED: {
    label: "Invoice",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  INTERCOMPANY_REQUEST: { label: "Intercompany", className: "bg-purple-500/15 text-purple-600 border-purple-300/50" },
  FACTORY_CONTAINER_OFFLOADED: {
    label: "Offload",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_PAYROLL_GENERATED: {
    label: "Payroll",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_BALES_FINALIZED: {
    label: "Production",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_MIX_BATCH_CREATED: { label: "Production", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  FACTORY_MIX_BATCH_COMPLETED: {
    label: "Production",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_DISPATCH_TRIP_CREATED: { label: "Dispatch", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  FACTORY_DISPATCH_TRIP_CLOSED: {
    label: "Dispatch",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_DISPATCH_TRIP_REOPENED: {
    label: "Dispatch",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  FACTORY_DISPATCH_TRIP_POSTED: {
    label: "Dispatch",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_DISPATCH_TRIP_REVERSED: {
    label: "Dispatch",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  FACTORY_ATTENDANCE_UPDATED: { label: "Attendance", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_FX_REVALUATION_POSTED: { label: "FX Revaluation", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_INTERCOMPANY_PAYMENT_POSTED: {
    label: "Intercompany",
    className: "bg-purple-500/15 text-purple-600 border-purple-300/50",
  },
  ERP_VOUCHER_UPDATED: {
    label: "Voucher",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_VOUCHER_DELETED: {
    label: "Voucher",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_PAYMENT_POSTED: {
    label: "Payment",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_RECEIPT_POSTED: {
    label: "Receipt",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_INVOICE_OVERDUE: {
    label: "Overdue",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_RECONCILIATION_ISSUE: {
    label: "Reconciliation",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_VOUCHER_CREATED: { label: "Voucher", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_VOUCHER_POSTED: {
    label: "Voucher",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  ERP_CREDIT_NOTE_CREATED: {
    label: "Credit Note",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_CREDIT_NOTE_UPDATED: {
    label: "Credit Note",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_STOCK_ADJUSTMENT_CREATED: {
    label: "Inventory",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_STOCK_ADJUSTMENT_UPDATED: {
    label: "Inventory",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_PURCHASE_ORDER_IMPORTED: { label: "Purchasing", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_PURCHASE_ORDER_UPDATED: { label: "Purchasing", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  ERP_PURCHASE_ORDER_DELETED: { label: "Purchasing", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  SECURITY_ACCOUNT_ALERT: { label: "Security", className: "bg-destructive/10 text-destructive border-destructive/30" },
  TICKET_CREATED: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_SEEN: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_START: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_FINALIZE: {
    label: "Ticket",
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  TICKET_REOPEN: {
    label: "Ticket",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  TICKET_COMMENT: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_ATTACHMENT: { label: "Ticket", className: "bg-blue-500/15 text-blue-600 border-blue-300/50" },
  TICKET_OVERDUE: {
    label: "Overdue",
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
};

const notificationRoutes = new Map<string, string>([
  ["ERP_VOUCHER_UPDATED", "/daybook"],
  ["ERP_VOUCHER_DELETED", "/daybook"],
  ["ERP_PAYMENT_POSTED", "/daybook"],
  ["ERP_RECEIPT_POSTED", "/daybook"],
  ["ERP_INVOICE_OVERDUE", "/daybook"],
  ["ERP_RECONCILIATION_ISSUE", "/daybook"],
  ["ERP_FX_REVALUATION_POSTED", "/daybook"],
  ["ERP_INTERCOMPANY_PAYMENT_POSTED", "/daybook"],
  ["ERP_VOUCHER_CREATED", "/daybook"],
  ["ERP_VOUCHER_POSTED", "/daybook"],
  ["ERP_CREDIT_NOTE_CREATED", "/daybook"],
  ["ERP_CREDIT_NOTE_UPDATED", "/daybook"],
  ["ERP_STOCK_ADJUSTMENT_CREATED", "/daybook"],
  ["ERP_STOCK_ADJUSTMENT_UPDATED", "/daybook"],
  ["ERP_PURCHASE_ORDER_UPDATED", "/daybook"],
  ["ERP_PURCHASE_ORDER_DELETED", "/daybook"],
  ["ERP_PURCHASE_ORDER_IMPORTED", "/daybook"],
  ["FACTORY_PAYROLL_GENERATED", "/factory/worker-payroll"],
  ["FACTORY_CONTAINER_OFFLOADED", "/factory/raw-stock"],
  ["FACTORY_BALES_FINALIZED", "/factory/raw-stock"],
  ["FACTORY_MIX_BATCH_CREATED", "/factory/raw-stock"],
  ["FACTORY_MIX_BATCH_COMPLETED", "/factory/raw-stock"],
  ["FACTORY_DISPATCH_TRIP_CREATED", "/factory/invoicing"],
  ["FACTORY_DISPATCH_TRIP_CLOSED", "/factory/invoicing"],
  ["FACTORY_DISPATCH_TRIP_REOPENED", "/factory/invoicing"],
  ["FACTORY_DISPATCH_TRIP_POSTED", "/factory/invoicing"],
  ["FACTORY_DISPATCH_TRIP_REVERSED", "/factory/invoicing"],
  ["FACTORY_ATTENDANCE_UPDATED", "/factory/workers"],
  ["LOADING_STARTED", "/factory/sales/loadings"],
  ["LOADING_FINALIZED", "/factory/invoicing"],
  ["INVOICE_PENDING", "/factory/invoicing"],
  ["INVOICE_FINALIZED", "/factory/invoicing"],
]);
export function getNavPath(item: NotificationItem, isFactory: boolean): string | null {
  if (hasSupportTicketTarget(item)) {
    return `${isFactory ? "/factory/tickets" : "/tickets"}?ticketId=${item.entityId}`;
  }
  if (item.eventType === "FACTORY_IGNORE_PROFORMA_APPROVAL") {
    return item.entityId ? `/factory/sales/loading/new?orderId=${item.entityId}` : "/factory/sales/loadings";
  }
  return notificationRoutes.get(item.eventType) ?? null;
}

function hasSupportTicketTarget(item: NotificationItem) {
  return item.entityType === "support_ticket" && item.entityId && item.entityId > 0;
}

export function formatAmount(amount: string) {
  const n = parseFloat(amount);
  const decimals = Number.isInteger(n) ? 0 : 2;
  return formatUsd(n, decimals);
}
