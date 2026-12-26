import { panelsText } from "@/i18n/catalog/panels";
/** Developer-only navigation catalog. Paths match the existing role-guarded routes. */
export type AccountingToolboxMode = "erp" | "factory" | "properties";
export type AccountingToolCategory =
  "Reconciliation" | "Reporting & history" | "Release & audit" | "Diagnostics & maintenance";
export interface AccountingToolLink {
  label: string;
  description: string;
  path: string;
  category: AccountingToolCategory;
}

type MakeLink = (
  slug: string,
  label: string,
  description: string,
  category: AccountingToolCategory
) => AccountingToolLink;

function productionLinks(mode: AccountingToolboxMode, link: MakeLink): AccountingToolLink[] {
  return mode === "erp"
    ? [
        link(
          "erp-inventory",
          panelsText("panels.inventoryCogsAccounting"),
          panelsText("panels.erpStockAndCost"),
          "Reconciliation"
        ),
        link(
          "factory-production",
          panelsText("panels.factoryProductionAccounting"),
          panelsText("panels.factoryProductionAccountingChe"),
          "Reconciliation"
        ),
      ]
    : mode === "factory"
      ? [
          link(
            "production",
            panelsText("panels.factoryProductionAccounting"),
            panelsText("panels.factoryProductionAccountingChe"),
            "Reconciliation"
          ),
        ]
      : [];
}

export function getAccountingToolLinks(mode: AccountingToolboxMode): AccountingToolLink[] {
  const root = mode === "erp" ? "/accounting" : `/${mode}/accounting`;
  const link: MakeLink = (slug, label, description, category) => ({
    path: `${root}/${slug}`,
    label,
    description,
    category,
  });
  return [
    link(
      "open-items",
      panelsText("panels.openItems"),
      panelsText("panels.outstandingAndUnappliedItems"),
      "Reconciliation"
    ),
    link(
      "cash-bank",
      panelsText("panels.bankCashReconciliation"),
      panelsText("panels.cashAndBankReconciliation"),
      "Reconciliation"
    ),
    link(
      "monetary-fx",
      panelsText("panels.multiCurrencyAccounting"),
      panelsText("panels.fxAndMonetaryBalance"),
      "Reconciliation"
    ),
    ...productionLinks(mode, link),
    link(
      "rentals",
      panelsText("panels.rentalAccounting"),
      panelsText("panels.rentalAccountingReview"),
      "Reconciliation"
    ),
    link(
      "consolidation",
      panelsText("panels.intercompanyConsolidation"),
      panelsText("panels.groupAndIntercompanyReporting"),
      "Reporting & history"
    ),
    link(
      "history",
      panelsText("panels.historicalAccounting"),
      panelsText("panels.historicalAccountingReview"),
      "Reporting & history"
    ),
    link(
      "statements",
      panelsText("panels.financialStatements"),
      panelsText("panels.financialStatementsAndReportin"),
      "Reporting & history"
    ),
    link(
      "fiscal-review",
      panelsText("panels.fiscalClosingAudit"),
      panelsText("panels.fiscalCloseAndAudit"),
      "Release & audit"
    ),
    link(
      "dashboard",
      panelsText("panels.unifiedAccountingDashboard"),
      panelsText("panels.accountingOverviewAndReadiness"),
      "Reporting & history"
    ),
    link(
      "rollout",
      panelsText("panels.unifiedAccountingRollout"),
      panelsText("panels.releaseReadinessAndReview"),
      "Release & audit"
    ),
  ];
}

const item = (label: string, description: string, path: string): AccountingToolLink => ({
  label,
  description,
  path,
  category: "Diagnostics & maintenance",
});

/** Existing maintenance routes, deliberately not remapped or redirected. The toolbox is Developer-only. */
export function getDeveloperMaintenanceLinks(mode: AccountingToolboxMode): AccountingToolLink[] {
  if (mode === "erp") return erpMaintenanceLinks();
  if (mode === "factory")
    return [
      item(
        panelsText("panels.orphanedRecords"),
        panelsText("panels.inspectRecordsWithMissing"),
        "/factory/orphaned-records"
      ),
      item(
        panelsText("panels.inventoryRepair"),
        panelsText("panels.reviewInventoryDiscrepancies"),
        "/factory/inventory-repair"
      ),
      item(
        panelsText("panels.importCycleDiagnostics"),
        panelsText("panels.investigateImportCycleProblems"),
        "/factory/import-cycle-diagnostics"
      ),
      item(
        panelsText("panels.deletedItems"),
        panelsText("panels.inspectHistoricalDeletionsAnd"),
        "/factory/deleted-items"
      ),
      item(
        panelsText("panels.balanceRepair"),
        panelsText("panels.reviewLedgerReconciliationAnd"),
        "/factory/balance-repair"
      ),
      item(
        panelsText("panels.netPositionDetails"),
        panelsText("panels.inspectTheFactoryNet"),
        "/factory/net-position-details"
      ),
    ];
  return [
    item(
      panelsText("panels.orphanedRecords"),
      panelsText("panels.inspectRecordsWithMissing"),
      "/properties/orphaned-records"
    ),
    item(
      panelsText("panels.inventoryRepair"),
      panelsText("panels.reviewInventoryDiscrepancies"),
      "/properties/inventory-repair"
    ),
    item(
      panelsText("panels.importCycleDiagnostics"),
      panelsText("panels.investigateImportCycleProblems"),
      "/properties/import-cycle-diagnostics"
    ),
    item(
      panelsText("panels.deletedItems"),
      panelsText("panels.inspectHistoricalDeletionsAnd"),
      "/properties/deleted-items"
    ),
    item(
      panelsText("panels.balanceRepair"),
      panelsText("panels.reviewLedgerReconciliationAnd"),
      "/properties/balance-repair"
    ),
    item(
      panelsText("panels.netPositionDetails"),
      panelsText("panels.inspectThePropertiesNet"),
      "/properties/net-position-details"
    ),
  ];
}

function erpMaintenanceLinks(): AccountingToolLink[] {
  return [
    item(panelsText("panels.orphanedRecords"), panelsText("panels.inspectRecordsWithMissing"), "/orphaned-records"),
    item(panelsText("panels.inventoryRepair"), panelsText("panels.reviewInventoryDiscrepancies"), "/inventory-repair"),
    item(panelsText("panels.balanceRepair"), panelsText("panels.reviewLedgerReconciliationAnd"), "/balance-repair"),
    item(
      panelsText("panels.historicalOpeningValues"),
      panelsText("panels.recordTheCurrencyOf"),
      "/accounts/historical-openings"
    ),
    item(
      panelsText("panels.convergenceReconciliation"),
      panelsText("panels.reviewSourceEvidenceAnd"),
      "/convergence-reconciliation"
    ),
    item(
      panelsText("panels.importCycleDiagnostics"),
      panelsText("panels.investigateImportCycleProblems"),
      "/import-cycle-diagnostics"
    ),
    item(
      panelsText("panels.accountMigration"),
      panelsText("panels.restrictedLedgerMigrationTool"),
      "/account-migration"
    ),
    item(panelsText("panels.deletedItems"), panelsText("panels.inspectHistoricalDeletionsAnd"), "/deleted-items"),
  ];
}
