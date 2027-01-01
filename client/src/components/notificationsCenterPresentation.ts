import { isHiddenPage } from "@shared/hiddenPages";
import { statusPillClass } from "@/lib/statusColors";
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

const LOADING_EVENT = {
  get label() {
    return panelsText("panels.loading2");
  },
  className: statusPillClass("info"),
};

export const EVENT_META: Record<string, { label: string; className: string }> = {
  FACTORY_IGNORE_PROFORMA_APPROVAL: {
    get label() {
      return panelsText("panels.ignoreProforma");
    },
    className: statusPillClass("warning"),
  },
  LOADING_STARTED: LOADING_EVENT,
  LOADING_FINALIZED: LOADING_EVENT,
  INVOICE_PENDING: {
    get label() {
      return panelsText("panels.invoice");
    },
    className: statusPillClass("warning"),
  },
  INVOICE_FINALIZED: {
    get label() {
      return panelsText("panels.invoice");
    },
    className: statusPillClass("success"),
  },
  INTERCOMPANY_REQUEST: {
    get label() {
      return panelsText("panels.intercompany");
    },
    className: statusPillClass("accent"),
  },
  FACTORY_CONTAINER_OFFLOADED: {
    get label() {
      return panelsText("panels.offload");
    },
    className: statusPillClass("success"),
  },
  FACTORY_PAYROLL_GENERATED: {
    get label() {
      return panelsText("panels.payroll");
    },
    className: statusPillClass("success"),
  },
  FACTORY_BALES_FINALIZED: {
    get label() {
      return panelsText("panels.production");
    },
    className: statusPillClass("success"),
  },
  FACTORY_MIX_BATCH_CREATED: {
    get label() {
      return panelsText("panels.production");
    },
    className: statusPillClass("info"),
  },
  FACTORY_MIX_BATCH_COMPLETED: {
    get label() {
      return panelsText("panels.production");
    },
    className: statusPillClass("success"),
  },
  FACTORY_DISPATCH_TRIP_CREATED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: statusPillClass("info"),
  },
  FACTORY_DISPATCH_TRIP_CLOSED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: statusPillClass("success"),
  },
  FACTORY_DISPATCH_TRIP_REOPENED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: statusPillClass("warning"),
  },
  FACTORY_DISPATCH_TRIP_POSTED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: statusPillClass("success"),
  },
  FACTORY_DISPATCH_TRIP_REVERSED: {
    get label() {
      return panelsText("panels.dispatch");
    },
    className: statusPillClass("warning"),
  },
  FACTORY_ATTENDANCE_UPDATED: {
    get label() {
      return panelsText("panels.attendance");
    },
    className: statusPillClass("info"),
  },
  ERP_FX_REVALUATION_POSTED: {
    get label() {
      return panelsText("panels.fxRevaluation");
    },
    className: statusPillClass("info"),
  },
  ERP_INTERCOMPANY_PAYMENT_POSTED: {
    get label() {
      return panelsText("panels.intercompany");
    },
    className: statusPillClass("accent"),
  },
  ERP_VOUCHER_UPDATED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: statusPillClass("warning"),
  },
  ERP_VOUCHER_DELETED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: statusPillClass("warning"),
  },
  ERP_PAYMENT_POSTED: {
    get label() {
      return panelsText("panels.payment");
    },
    className: statusPillClass("warning"),
  },
  ERP_RECEIPT_POSTED: {
    get label() {
      return panelsText("panels.receipt");
    },
    className: statusPillClass("warning"),
  },
  ERP_INVOICE_OVERDUE: {
    get label() {
      return panelsText("panels.overdue");
    },
    className: statusPillClass("warning"),
  },
  ERP_RECONCILIATION_ISSUE: {
    get label() {
      return panelsText("panels.reconciliation");
    },
    className: statusPillClass("warning"),
  },
  ERP_VOUCHER_CREATED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: statusPillClass("info"),
  },
  ERP_VOUCHER_POSTED: {
    get label() {
      return panelsText("panels.voucher");
    },
    className: statusPillClass("success"),
  },
  ERP_CREDIT_NOTE_CREATED: {
    get label() {
      return panelsText("panels.creditNote");
    },
    className: statusPillClass("warning"),
  },
  ERP_CREDIT_NOTE_UPDATED: {
    get label() {
      return panelsText("panels.creditNote");
    },
    className: statusPillClass("warning"),
  },
  ERP_STOCK_ADJUSTMENT_CREATED: {
    get label() {
      return panelsText("panels.inventory");
    },
    className: statusPillClass("warning"),
  },
  ERP_STOCK_ADJUSTMENT_UPDATED: {
    get label() {
      return panelsText("panels.inventory");
    },
    className: statusPillClass("warning"),
  },
  ERP_PURCHASE_ORDER_IMPORTED: {
    get label() {
      return panelsText("panels.purchasing");
    },
    className: statusPillClass("info"),
  },
  ERP_PURCHASE_ORDER_UPDATED: {
    get label() {
      return panelsText("panels.purchasing");
    },
    className: statusPillClass("info"),
  },
  ERP_PURCHASE_ORDER_DELETED: {
    get label() {
      return panelsText("panels.purchasing");
    },
    className: statusPillClass("info"),
  },
  SECURITY_ACCOUNT_ALERT: {
    get label() {
      return panelsText("panels.security");
    },
    className: statusPillClass("danger"),
  },
  TICKET_CREATED: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: statusPillClass("info"),
  },
  TICKET_SEEN: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: statusPillClass("info"),
  },
  TICKET_START: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: statusPillClass("info"),
  },
  TICKET_FINALIZE: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: statusPillClass("success"),
  },
  TICKET_REOPEN: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: statusPillClass("warning"),
  },
  TICKET_COMMENT: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: statusPillClass("info"),
  },
  TICKET_ATTACHMENT: {
    get label() {
      return panelsText("panels.ticket");
    },
    className: statusPillClass("info"),
  },
  TICKET_OVERDUE: {
    get label() {
      return panelsText("panels.overdue");
    },
    className: statusPillClass("warning"),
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
    if (isHiddenPage("/tickets")) return null;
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
