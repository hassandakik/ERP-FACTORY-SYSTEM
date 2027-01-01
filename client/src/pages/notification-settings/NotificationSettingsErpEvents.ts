import { FileText, ArrowLeftRight } from "lucide-react";
import { notificationSettingsText } from "@/i18n/catalog/notification-settings";

export const ERP_NOTIFICATION_EVENTS = [
  {
    id: "ERP_FX_REVALUATION_POSTED",
    get label() {
      return notificationSettingsText("notification-settings.fxRevaluationPosted");
    },
    get description() {
      return notificationSettingsText("notification-settings.automaticFxValuationJournal");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_INTERCOMPANY_PAYMENT_POSTED",
    get label() {
      return notificationSettingsText("notification-settings.intercompanyPaymentPosted");
    },
    get description() {
      return notificationSettingsText("notification-settings.aMirroredIntercompanyPayment");
    },
    icon: ArrowLeftRight,
    get group() {
      return notificationSettingsText("notification-settings.intercompany");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_VOUCHER_UPDATED",
    get label() {
      return notificationSettingsText("notification-settings.voucherUpdated");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpJournalVoucher");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_VOUCHER_DELETED",
    get label() {
      return notificationSettingsText("notification-settings.voucherDeleted");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpJournalOr");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_PAYMENT_POSTED",
    get label() {
      return notificationSettingsText("notification-settings.paymentPosted");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpOutgoingPayment");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_RECEIPT_POSTED",
    get label() {
      return notificationSettingsText("notification-settings.receiptPosted");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpIncomingReceipt");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_INVOICE_OVERDUE",
    get label() {
      return notificationSettingsText("notification-settings.customerPaymentOverdue");
    },
    get description() {
      return notificationSettingsText("notification-settings.aCustomerSOpen");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_RECONCILIATION_ISSUE",
    get label() {
      return notificationSettingsText("notification-settings.reconciliationIssue");
    },
    get description() {
      return notificationSettingsText("notification-settings.aScheduledAccountingInventory");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_VOUCHER_CREATED",
    get label() {
      return notificationSettingsText("notification-settings.voucherCreated");
    },
    get description() {
      return notificationSettingsText("notification-settings.aNewErpVoucher");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_VOUCHER_POSTED",
    get label() {
      return notificationSettingsText("notification-settings.voucherPosted");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpVoucherIs");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_CREDIT_NOTE_CREATED",
    get label() {
      return notificationSettingsText("notification-settings.creditDebitNoteCreated");
    },
    get description() {
      return notificationSettingsText("notification-settings.aCreditOrDebit");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_CREDIT_NOTE_UPDATED",
    get label() {
      return notificationSettingsText("notification-settings.creditDebitNoteUpdated");
    },
    get description() {
      return notificationSettingsText("notification-settings.aCreditOrDebit2");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.accounting");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_STOCK_ADJUSTMENT_CREATED",
    get label() {
      return notificationSettingsText("notification-settings.stockAdjustmentCreated");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpStockAdjustment");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.inventory");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_STOCK_ADJUSTMENT_UPDATED",
    get label() {
      return notificationSettingsText("notification-settings.stockAdjustmentUpdated");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpStockAdjustment2");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.inventory");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_PURCHASE_ORDER_IMPORTED",
    get label() {
      return notificationSettingsText("notification-settings.purchaseOrderImported");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpPurchaseOrder");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.purchasing");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_PURCHASE_ORDER_UPDATED",
    get label() {
      return notificationSettingsText("notification-settings.purchaseOrderUpdated");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpPurchaseOrder2");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.purchasing");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "ERP_PURCHASE_ORDER_DELETED",
    get label() {
      return notificationSettingsText("notification-settings.purchaseOrderDeleted");
    },
    get description() {
      return notificationSettingsText("notification-settings.anErpPurchaseOrder3");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.purchasing");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "INTERCOMPANY_REQUEST",
    get label() {
      return notificationSettingsText("notification-settings.intercompanyRequest");
    },
    get description() {
      return notificationSettingsText("notification-settings.triggeredWhenANew");
    },
    icon: ArrowLeftRight,
    get group() {
      return notificationSettingsText("notification-settings.intercompany");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
] as const;
