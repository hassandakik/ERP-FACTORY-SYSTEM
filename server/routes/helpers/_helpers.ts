// Compatibility barrel — all existing imports from this path continue to work.
// Implementation has been split into focused files under server/routes/helpers/.

// Evaluate the emergency impersonation policy before authRoutes reads
// process.env.MASTER_PASSWORD into its module-level constants.
import "./masterPasswordPolicy";

export { upload, spreadsheetUpload, generalUpload } from "./uploadHelpers";

export { hashPassword, isLegacySHA256Hash, verifyPassword, verifyPasswordBcryptOnly } from "./passwordHelpers";

export { logAudit } from "./auditWriteAdapter";
export {
  snapshotVoucherEntries,
  buildVoucherChangesForCreate,
  buildVoucherChangesForDelete,
  buildVoucherChangesForUpdate,
  buildItemLevelChanges,
} from "./auditHelpers";

export { getCurrentExchangeRate } from "./exchangeRateHelpers";

export { runIntercompanyPosTransfer, recalculateIntercompanyForDate } from "./intercompanyHelpers";

export { calculateHistoricalLocationInventory } from "./inventoryHistoryHelpers";

export { syncEmployeeBalancesFromEntries } from "./employeeHelpers";

export {
  resolveParentCompanyId,
  isParentCompanyContext,
  getSupplierBalanceForContext,
  authorizeCompanyIdParam,
  ParentCompanyNotConfiguredError,
} from "./supplierBalanceHelpers";
