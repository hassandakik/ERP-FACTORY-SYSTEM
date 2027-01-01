import { Truck, FileText, CheckCircle2 } from "lucide-react";
import { notificationSettingsText } from "@/i18n/catalog/notification-settings";

export const FACTORY_NOTIFICATION_EVENTS = [
  {
    id: "FACTORY_CONTAINER_OFFLOADED",
    get label() {
      return notificationSettingsText("notification-settings.containerOffloaded");
    },
    get description() {
      return notificationSettingsText("notification-settings.aFactoryRawStock");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.production");
    },
    color: "text-success-soft-foreground",
    bg: "bg-success-soft",
  },
  {
    id: "FACTORY_PAYROLL_GENERATED",
    get label() {
      return notificationSettingsText("notification-settings.payrollGenerated");
    },
    get description() {
      return notificationSettingsText("notification-settings.aFactoryPayrollBatch");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.payroll");
    },
    color: "text-success-soft-foreground",
    bg: "bg-success-soft",
  },

  {
    id: "FACTORY_BALES_FINALIZED",
    get label() {
      return notificationSettingsText("notification-settings.balesFinalized");
    },
    get description() {
      return notificationSettingsText("notification-settings.aFactoryPressingBatch");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.production");
    },
    color: "text-success-soft-foreground",
    bg: "bg-success-soft",
  },
  {
    id: "FACTORY_MIX_BATCH_CREATED",
    get label() {
      return notificationSettingsText("notification-settings.mixBatchCreated");
    },
    get description() {
      return notificationSettingsText("notification-settings.aFactoryMixBatch");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.production");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "FACTORY_MIX_BATCH_COMPLETED",
    get label() {
      return notificationSettingsText("notification-settings.mixBatchCompleted");
    },
    get description() {
      return notificationSettingsText("notification-settings.aFactoryMixBatch2");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.production");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "FACTORY_DISPATCH_TRIP_CREATED",
    get label() {
      return notificationSettingsText("notification-settings.dispatchTripCreated");
    },
    get description() {
      return notificationSettingsText("notification-settings.aNewTruckDispatch");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.dispatch");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "FACTORY_DISPATCH_TRIP_CLOSED",
    get label() {
      return notificationSettingsText("notification-settings.dispatchTripClosed");
    },
    get description() {
      return notificationSettingsText("notification-settings.aFactoryTripIs");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.dispatch");
    },
    color: "text-success-soft-foreground",
    bg: "bg-success-soft",
  },
  {
    id: "FACTORY_DISPATCH_TRIP_REOPENED",
    get label() {
      return notificationSettingsText("notification-settings.dispatchTripReopened");
    },
    get description() {
      return notificationSettingsText("notification-settings.aSupervisorReopensA");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.dispatch");
    },
    color: "text-warning-soft-foreground",
    bg: "bg-warning-soft",
  },
  {
    id: "FACTORY_DISPATCH_TRIP_POSTED",
    get label() {
      return notificationSettingsText("notification-settings.dispatchTripPosted");
    },
    get description() {
      return notificationSettingsText("notification-settings.aSignedTripIs");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.dispatch");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "FACTORY_DISPATCH_TRIP_REVERSED",
    get label() {
      return notificationSettingsText("notification-settings.dispatchTripReversed");
    },
    get description() {
      return notificationSettingsText("notification-settings.aPostedFactoryDispatch");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.dispatch");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "FACTORY_ATTENDANCE_UPDATED",
    get label() {
      return notificationSettingsText("notification-settings.attendanceUpdated");
    },
    get description() {
      return notificationSettingsText("notification-settings.factoryWorkerAttendanceRecords");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.attendance");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "LOADING_STARTED",
    get label() {
      return notificationSettingsText("notification-settings.loadingStarted");
    },
    get description() {
      return notificationSettingsText("notification-settings.triggeredWhenANew2");
    },
    icon: Truck,
    get group() {
      return notificationSettingsText("notification-settings.loading");
    },
    color: "text-brand-soft-foreground",
    bg: "bg-brand/10",
  },
  {
    id: "LOADING_FINALIZED",
    get label() {
      return notificationSettingsText("notification-settings.loadingFinalized");
    },
    get description() {
      return notificationSettingsText("notification-settings.triggeredWhenBalesAre");
    },
    icon: CheckCircle2,
    get group() {
      return notificationSettingsText("notification-settings.loading");
    },
    color: "text-success-soft-foreground",
    bg: "bg-success-soft",
  },
  {
    id: "FACTORY_IGNORE_PROFORMA_APPROVAL",
    get label() {
      return notificationSettingsText("notification-settings.ignoreProforma");
    },
    get description() {
      return notificationSettingsText("notification-settings.anIgnoreProformaApproval");
    },
    icon: CheckCircle2,
    get group() {
      return notificationSettingsText("notification-settings.loading");
    },
    color: "text-warning-soft-foreground",
    bg: "bg-warning-soft",
  },
  {
    id: "INVOICE_PENDING",
    get label() {
      return notificationSettingsText("notification-settings.invoicePending");
    },
    get description() {
      return notificationSettingsText("notification-settings.triggeredWhenALoading");
    },
    icon: FileText,
    get group() {
      return notificationSettingsText("notification-settings.invoice");
    },
    color: "text-warning-soft-foreground",
    bg: "bg-warning-soft",
  },
  {
    id: "INVOICE_FINALIZED",
    get label() {
      return notificationSettingsText("notification-settings.invoiceFinalized");
    },
    get description() {
      return notificationSettingsText("notification-settings.triggeredWhenAnInvoice");
    },
    icon: CheckCircle2,
    get group() {
      return notificationSettingsText("notification-settings.invoice");
    },
    color: "text-success-soft-foreground",
    bg: "bg-success-soft",
  },
] as const;
