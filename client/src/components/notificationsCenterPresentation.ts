import { formatUsd } from "@/lib/moneyDisplay";
import type { NotificationItem, TabId } from "./useNotificationsCenterStateTypes";
import { panelsText } from "@/i18n/catalog/panels";

export const TABS: { id: TabId; label: string }[] = [
  {
    id: "all",
    get label() {
      return panelsText("panels.all");
    },
  },
  {
    id: "loading",
    get label() {
      return panelsText("panels.loading2");
    },
  },
  {
    id: "invoice",
    get label() {
      return panelsText("panels.invoice");
    },
  },
  {
    id: "intercompany",
    get label() {
      return panelsText("panels.intercompany");
    },
  },
  { id: "erp", label: "ERP" },
  {
    id: "factory",
    get label() {
      return panelsText("panels.factory");
    },
  },
];

export const EVENT_META: Record<string, { label: string; className: string }> = {
  FACTORY_IGNORE_PROFORMA_APPROVAL: {
    get label() {
      return panelsText("panels.ignoreProforma");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  LOADING_STARTED: {
    get label() {
      return panelsText("panels.loading2");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  LOADING_FINALIZED: {
    get label() {
      return panelsText("panels.loading2");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  INVOICE_PENDING: {
    get label() {
      return panelsText("panels.invoice");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  INVOICE_FINALIZED: {
    get label() {
      return panelsText("panels.invoice");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  INTERCOMPANY_REQUEST: {
    get label() {
      return panelsText("panels.intercompany");
    },
    className: "bg-purple-500/15 text-purple-600 border-purple-300/50",
  },
  FACTORY_CONTAINER_OFFLOADED: {
    get label() {
      return panelsText("panels.offload");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_PAYROLL_GENERATED: {
    get label() {
      return panelsText("panels.payroll");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_BALES_FINALIZED: {
    get label() {
      return panelsText("panels.production");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_MIX_BATCH_CREATED: {
    get label() {
      return panelsText("panels.production");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  FACTORY_MIX_BATCH_COMPLETED: {
    get label() {
      return panelsText("panels.production");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_DISPATCH_TRIP_CREATED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  FACTORY_DISPATCH_TRIP_CLOSED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_DISPATCH_TRIP_REOPENED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  FACTORY_DISPATCH_TRIP_POSTED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  FACTORY_DISPATCH_TRIP_REVERSED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  FACTORY_ATTENDANCE_UPDATED: {
    get label() {
      return panelsText("panels.attendance");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  ERP_FX_REVALUATION_POSTED: {
    get label() {
      return panelsText("panels.fxRevaluation");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  ERP_INTERCOMPANY_PAYMENT_POSTED: {
    get label() {
      return panelsText("panels.intercompany");
    },
    className: "bg-purple-500/15 text-purple-600 border-purple-300/50",
  },
  ERP_VOUCHER_UPDATED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_VOUCHER_DELETED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_PAYMENT_POSTED: {
    get label() {
      return panelsText("panels.payment");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_RECEIPT_POSTED: {
    get label() {
      return panelsText("panels.receipt");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_INVOICE_OVERDUE: {
    get label() {
      return panelsText("panels.overdue");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_RECONCILIATION_ISSUE: {
    get label() {
      return panelsText("panels.reconciliation");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_VOUCHER_CREATED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  ERP_VOUCHER_POSTED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  ERP_CREDIT_NOTE_CREATED: {
    get label() {
      return panelsText("panels.creditNote");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_CREDIT_NOTE_UPDATED: {
    get label() {
      return panelsText("panels.creditNote");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_STOCK_ADJUSTMENT_CREATED: {
    get label() {
      return panelsText("panels.inventory");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_STOCK_ADJUSTMENT_UPDATED: {
    get label() {
      return panelsText("panels.inventory");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  ERP_PURCHASE_ORDER_IMPORTED: {
    get label() {
      return panelsText("panels.purchasing");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  ERP_PURCHASE_ORDER_UPDATED: {
    get label() {
      return panelsText("panels.purchasing");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  ERP_PURCHASE_ORDER_DELETED: {
    get label() {
      return panelsText("panels.purchasing");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  SECURITY_ACCOUNT_ALERT: {
    get label() {
      return panelsText("panels.security");
    },
    className: "bg-destructive/10 text-destructive border-destructive/30",
  },
  TICKET_CREATED: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  TICKET_SEEN: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  TICKET_START: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  TICKET_FINALIZE: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: "bg-success-soft text-success-soft-foreground border-success-soft-border",
  },
  TICKET_REOPEN: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
  },
  TICKET_COMMENT: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  TICKET_ATTACHMENT: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: "bg-blue-500/15 text-blue-600 border-blue-300/50",
  },
  TICKET_OVERDUE: {
    get label() {
      return panelsText("panels.overdue");
    },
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
