import type { Express } from "express";
import { registerUserManagementRoutes } from "./userManagementRoutes";
import { registerPermissionControlCenterRoutes } from "./permissionControlCenterRoutes";
import { registerCompanySettingsRoutes } from "./companySettingsRoutes";
import { registerExcelAppearanceRoutes } from "../excelAppearanceRoutes";
import { registerAccountMigrationRoundTripRoutes } from "./accountMigrationRoundTripRoutes";
import { registerAccountMigrationSafeRoutes } from "./accountMigrationSafeRoutes";
import { registerImportExportRoutes } from "./import-export";
import { registerPoSupplierReconciliationRoutes } from "./poSupplierReconciliationRoutes";
import { registerAdminRepairRoutes } from "./repair";
import { registerDependentDeletedItemPermanentRoutes } from "./dependentDeletedItemPermanentRoutes";
import { registerDeletedItemsRoutes } from "./deleted-items";
import { registerSecurityAnomalyRoutes } from "./securityAnomalyRoutes";
import { registerSecurityPermissionRoutes } from "./securityPermissionRoutes";
import { registerGlobalForceRefreshRoutes } from "./globalForceRefreshRoutes";
import { registerAiConnectorRoutes } from "./registerAiConnectorRoutes";
import { registerSchemaDiagnosticRoutes } from "./schemaDiagnosticRoutes";
import { registerConvergenceReconciliationRoutes } from "./convergenceReconciliationRoutes";
import { registerIdempotencyClaimRoutes } from "./idempotencyClaimRoutes";
import { requirePrivilegedOperation } from "../../services/security/privilegedOperationEnforcementAdapter";
import {
  inventoryRebuildInputSchema,
  requireValidatedUnsafeInput,
} from "../../services/security/unsafeInputEnforcementAdapter";
import { requireStoredFileAccess } from "../../services/security/storedFileAccessAdapter";

export function registerAdminRoutes(app: Express) {
  app.use(
    "/api/admin/rebuild-inventory",
    requireValidatedUnsafeInput({
      operation: "inventory.rebuild",
      schema: inventoryRebuildInputSchema,
    }),
    requirePrivilegedOperation({
      domain: "inventory",
      action: "inventory.rebuild",
      kind: "recalculate",
      requiredPermission: "administration.repair",
      sourceType: "inventory-rebuild-request",
      expectedConfirmationToken: (companyId) => `REBUILD-INVENTORY:${companyId}`,
      allowDryRun: true,
    })
  );

  app.use("/api/files/:id/download", requireStoredFileAccess("download"));
  app.use("/api/files/:id/preview", requireStoredFileAccess("read"));

  registerUserManagementRoutes(app);
  registerPermissionControlCenterRoutes(app);
  registerCompanySettingsRoutes(app);
  registerExcelAppearanceRoutes(app);
  registerAccountMigrationRoundTripRoutes(app);
  registerAccountMigrationSafeRoutes(app);
  registerImportExportRoutes(app);
  registerPoSupplierReconciliationRoutes(app);
  registerAdminRepairRoutes(app);
  registerDependentDeletedItemPermanentRoutes(app);
  registerDeletedItemsRoutes(app);
  registerSecurityAnomalyRoutes(app);
  registerSecurityPermissionRoutes(app);
  registerGlobalForceRefreshRoutes(app);
  registerAiConnectorRoutes(app);
  registerSchemaDiagnosticRoutes(app);
  registerConvergenceReconciliationRoutes(app);
  registerIdempotencyClaimRoutes(app);
}
