import { settingsEditLogText } from "@/i18n/catalog/settings-edit-log";
// Extracted from ./AuditLogUtils.tsx

export const MODULE_LABEL_MAP: Record<string, string> = {
  get vouchers() {
    return settingsEditLogText("settings-edit-log.vouchers");
  },
  get voucher_entries() {
    return settingsEditLogText("settings-edit-log.journalEntries");
  },
  get ledger_accounts() {
    return settingsEditLogText("settings-edit-log.accounts");
  },
  get customers() {
    return settingsEditLogText("settings-edit-log.customers");
  },
  get suppliers() {
    return settingsEditLogText("settings-edit-log.suppliers");
  },
  get stock_items() {
    return settingsEditLogText("settings-edit-log.stockItems");
  },
  get inventory() {
    return settingsEditLogText("settings-edit-log.inventory");
  },
  get stock_transfers() {
    return settingsEditLogText("settings-edit-log.stockTransfers");
  },
  get stock_transfer_revisions() {
    return settingsEditLogText("settings-edit-log.stockTransferRevisions");
  },
  get containers() {
    return settingsEditLogText("settings-edit-log.containers");
  },
  get factory_containers() {
    return settingsEditLogText("settings-edit-log.factoryContainers");
  },
  get factory_offload_charges() {
    return settingsEditLogText("settings-edit-log.postOffloadCharges");
  },
  get factory_post_offload_charges() {
    return settingsEditLogText("settings-edit-log.postOffloadCharges");
  },
  get factory_container_commissions() {
    return settingsEditLogText("settings-edit-log.containerCommissions");
  },
  get factory_container_freight() {
    return settingsEditLogText("settings-edit-log.containerFreight");
  },
  get factory_container_extra_charges() {
    return settingsEditLogText("settings-edit-log.containerExtraCharges");
  },
  get factory_mix_batches() {
    return settingsEditLogText("settings-edit-log.mixBatches");
  },
  get factory_mix_batch_sources() {
    return settingsEditLogText("settings-edit-log.mixBatchSources");
  },
  get production_raw_stock() {
    return settingsEditLogText("settings-edit-log.rawMaterialStock");
  },
  get factory_raw_stock() {
    return settingsEditLogText("settings-edit-log.rawMaterialStock");
  },
  get factory_repairs() {
    return settingsEditLogText("settings-edit-log.factoryRepairs");
  },
  get factory_fx_repairs() {
    return settingsEditLogText("settings-edit-log.fxRepairs");
  },
  get factory_landed_cost_repairs() {
    return settingsEditLogText("settings-edit-log.landedCostRepairs");
  },
  get bales() {
    return settingsEditLogText("settings-edit-log.bales");
  },
  get factory_bales() {
    return settingsEditLogText("settings-edit-log.bales");
  },
  get factory_customer_orders() {
    return settingsEditLogText("settings-edit-log.factoryCustomerOrders");
  },
  get users() {
    return settingsEditLogText("settings-edit-log.users");
  },
  get user_company_roles() {
    return settingsEditLogText("settings-edit-log.rolesPermissions");
  },
  get exchange_rates() {
    return settingsEditLogText("settings-edit-log.exchangeRates");
  },
  get company_settings() {
    return settingsEditLogText("settings-edit-log.companySettings");
  },
  get reports() {
    return settingsEditLogText("settings-edit-log.reports");
  },
  get security_events() {
    return settingsEditLogText("settings-edit-log.securityEvents");
  },
  get remote_support_sessions() {
    return settingsEditLogText("settings-edit-log.remoteSupport");
  },
  get payroll_workers() {
    return settingsEditLogText("settings-edit-log.payrollWorkers");
  },
  get payroll_salaries() {
    return settingsEditLogText("settings-edit-log.payrollSalaries");
  },
  get rental_properties() {
    return settingsEditLogText("settings-edit-log.rentalProperties");
  },
  get rental_payments() {
    return settingsEditLogText("settings-edit-log.rentalPayments");
  },
  get pos_shifts() {
    return settingsEditLogText("settings-edit-log.posShifts");
  },
  get pos_sales() {
    return settingsEditLogText("settings-edit-log.posSales");
  },
  get pos_locations() {
    return settingsEditLogText("settings-edit-log.posLocations");
  },
};

export const ACTION_LABEL_MAP: Record<string, string> = {
  get create() {
    return settingsEditLogText("settings-edit-log.created");
  },
  get update() {
    return settingsEditLogText("settings-edit-log.updated");
  },
  get delete() {
    return settingsEditLogText("settings-edit-log.deleted");
  },
  get restore() {
    return settingsEditLogText("settings-edit-log.restored");
  },
  get reverse() {
    return settingsEditLogText("settings-edit-log.reversed");
  },
  get void() {
    return settingsEditLogText("settings-edit-log.voided");
  },
  get return() {
    return settingsEditLogText("settings-edit-log.returned");
  },
  get recalculate() {
    return settingsEditLogText("settings-edit-log.recalculated");
  },
  get repair() {
    return settingsEditLogText("settings-edit-log.repaired");
  },
  get import() {
    return settingsEditLogText("settings-edit-log.imported");
  },
  get export() {
    return settingsEditLogText("settings-edit-log.exported");
  },
  get send_whatsapp() {
    return settingsEditLogText("settings-edit-log.sentToWhatsapp");
  },
  get send_email() {
    return settingsEditLogText("settings-edit-log.sentByEmail2");
  },
  get approve() {
    return settingsEditLogText("settings-edit-log.approved");
  },
  get cancel() {
    return settingsEditLogText("settings-edit-log.cancelled");
  },
  get offload() {
    return settingsEditLogText("settings-edit-log.offloaded");
  },
  get transfer() {
    return settingsEditLogText("settings-edit-log.transferred");
  },
  get adjust() {
    return settingsEditLogText("settings-edit-log.adjusted");
  },
  get login() {
    return settingsEditLogText("settings-edit-log.login");
  },
  get permission_change() {
    return settingsEditLogText("settings-edit-log.permissionsChanged");
  },
  get settings_change() {
    return settingsEditLogText("settings-edit-log.settingsChanged");
  },
  get remote_support_session_started() {
    return settingsEditLogText("settings-edit-log.supportSessionStarted");
  },
  get remote_support_session_stopped() {
    return settingsEditLogText("settings-edit-log.supportSessionStopped");
  },
  get remote_support_screen_watch_started() {
    return settingsEditLogText("settings-edit-log.screenWatchStarted");
  },
  get remote_support_screen_watch_ended() {
    return settingsEditLogText("settings-edit-log.screenWatchEnded");
  },
  get remote_support_mouse_authorized() {
    return settingsEditLogText("settings-edit-log.mouseControlEnabled");
  },
  get remote_support_mouse_revoked() {
    return settingsEditLogText("settings-edit-log.mouseControlDisabled");
  },
  get remote_support_keyboard_authorized() {
    return settingsEditLogText("settings-edit-log.keyboardControlEnabled");
  },
  get remote_support_keyboard_revoked() {
    return settingsEditLogText("settings-edit-log.keyboardControlDisabled");
  },
  get remote_support_mouse_command() {
    return settingsEditLogText("settings-edit-log.mouseCommandRequested");
  },
  get remote_support_mouse_result() {
    return settingsEditLogText("settings-edit-log.mouseCommandResult");
  },
  get remote_support_keyboard_command() {
    return settingsEditLogText("settings-edit-log.keyboardCommandRequested");
  },
  get remote_support_keyboard_result() {
    return settingsEditLogText("settings-edit-log.keyboardCommandResult");
  },
  get remote_support_command_blocked() {
    return settingsEditLogText("settings-edit-log.remoteCommandBlocked");
  },
  get remote_support_permission_denied() {
    return settingsEditLogText("settings-edit-log.remoteSupportPermissionDenied");
  },
};

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

/** All action values accepted by the /api/audit-log endpoint. */
export const ALL_SUPPORTED_ACTIONS = [
  "create",
  "update",
  "delete",
  "restore",
  "reverse",
  "void",
  "return",
  "recalculate",
  "repair",
  "import",
  "export",
  "send_whatsapp",
  "send_email",
  "approve",
  "cancel",
  "offload",
  "transfer",
  "adjust",
  "login",
  "permission_change",
  "settings_change",
] as const;
