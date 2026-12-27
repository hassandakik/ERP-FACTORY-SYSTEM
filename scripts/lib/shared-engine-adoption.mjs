/**
 * Canonical service inventory for the architecture census.
 * An import is a lead for review, not evidence that every runtime path uses
 * the engine or that a module without an import is incorrectly implemented.
 */
const accounting = "server/services/accounting/";
const genericReports = [
  "server/helpers/calculateNetPositionAsOf.ts",
  "server/routes/stats/computeNetPositionFigures.ts",
  "server/routes/stats/statsNetProfitRoutesStep.ts",
];
const netPositionRuleConsumers = [...genericReports, accounting + "erpNetPositionClassifier.ts"];
const stockReports = [
  "server/helpers/calculateNetPositionAsOf.ts",
  "server/routes/stats/computeNetPositionFigures.ts",
  "server/routes/stats/computeNetProfitIncomeStatement.ts",
];
const otwReports = [
  "server/helpers/calculateNetPositionAsOf.ts",
  "server/routes/stats/computeNetPositionFigures.ts",
  "server/routes/stats/computeNetProfitBalances.ts",
];

export const canonicalEngines = [
  { key: "ledger-balances", file: accounting + "balances/ledgerBalanceEngine.ts" },
  { key: "voucher-posting", file: accounting + "centralPostingEngine.ts" },
  { key: "voucher-lifecycle", file: accounting + "voucher-lifecycle/voucherLifecycleService.ts" },
  {
    key: "company-voucher-lock",
    file: accounting + "shared/companyVoucherLock.ts",
    required: [accounting + "voucherCorrectionHelpers.ts", accounting + "databaseVoucherReversalLoader.ts"],
  },
  {
    key: "exact-voucher-reversal-identity",
    file: accounting + "shared/exactVoucherReversalIdentity.ts",
    required: [accounting + "voucherCorrectionHelpers.ts", accounting + "voucherReversal.ts"],
  },
  { key: "account-classification", file: accounting + "account/accountClassification.ts" },
  { key: "net-position-rules", file: accounting + "netPositionRules.ts", required: netPositionRuleConsumers },
  { key: "net-position-classifier", file: accounting + "erpNetPositionClassifier.ts", required: genericReports },
  {
    key: "net-position-ledger-balances",
    file: accounting + "balances/netPositionLedgerBalances.ts",
    required: ["server/helpers/calculateNetPositionAsOf.ts", "server/routes/stats/computeNetPositionFigures.ts"],
  },
  { key: "net-position-stock", file: accounting + "erpNetPositionStockSource.ts", required: stockReports },
  { key: "net-position-otw", file: accounting + "erp-net-position-otw/erpNetPositionOtw.ts", required: otwReports },
  { key: "fx-valuation", file: accounting + "monetary-fx/monetaryFxValuationService.ts" },
  {
    key: "recorded-fx-rate-query",
    file: accounting + "recordedExchangeRateQuery.ts",
    required: ["server/storage/accounting/exchange-rates.ts"],
  },
  // Rental posting now reads the canonical, direction-aware quote view. Keep
  // the runtime adoption requirement on its actual replacement engine.
  {
    key: "exchange-rate-store",
    file: "server/services/fx/exchangeRateService.ts",
    required: ["server/services/rental/rentalPaymentRate.ts"],
  },
  {
    key: "tenant-rental-contract-policy",
    file: "server/services/rental/tenantRentalContractPolicy.ts",
    required: ["server/services/stats/netProfitRentalSection.ts", "server/services/rental/shared/accrualContext.ts"],
  },
  {
    key: "erp-rental-position-math",
    file: "server/services/rental/erpRentalPositionMath.ts",
    required: ["server/services/stats/netProfitRentalSection.ts"],
  },
  { key: "accounting-integrity", file: accounting + "integrity/accountingIntegrityDiagnostic.ts" },
  { key: "inventory-movement", file: "server/services/inventory/stockMovementIntegrityService.ts" },
  { key: "inventory-valuation", file: "server/services/inventory/stock-valuation/stockValuation.ts" },
  { key: "retail-net-position-stock", file: "server/services/retail/retailNetPositionStock.ts" },
  {
    key: "cma-tracking-outcome",
    file: "server/lib/trackingProviders/cmaTrackingOutcome.ts",
    required: [
      "server/services/container-tracking/trackViaCmaProviders.ts",
      "server/services/factory-container-tracking/trackViaCmaProviders.ts",
    ],
  },
  { key: "authorization", file: "server/services/security/authorizationPolicy.ts" },
  { key: "company-transaction-scope", file: "server/services/security/transactionCompanyScope.ts" },
  { key: "audit-trail", file: "server/services/audit/auditService.ts" },
  { key: "request-tracing", file: "server/lib/traceContext.ts" },
  { key: "notification-delivery", file: "server/lib/notificationService.ts" },
  { key: "search-normalization", file: "shared/searchNormalization.ts" },
  { key: "download", file: "client/src/lib/downloadBlob.ts" },
  { key: "export", file: "client/src/lib/exportFile.ts" },
];

function directConsumers(records, file) {
  const runtime = new Set();
  const typeOnly = new Set();
  for (const record of records) {
    if (record.category !== "application" || record.file === file) continue;
    for (const dependency of record.imports) {
      if (dependency.target !== file) continue;
      (dependency.type === "type" ? typeOnly : runtime).add(record.file);
    }
  }
  return { runtime: [...runtime].sort(), typeOnly: [...typeOnly].filter((file) => !runtime.has(file)).sort() };
}

export function buildSharedEngineAdoption(records, engines = canonicalEngines) {
  const files = new Set(records.map((record) => record.file));
  const entries = engines.map(({ key, file, required = [] }) => {
    const { runtime, typeOnly } = directConsumers(records, file);
    const missingRequiredConsumers = required.filter((consumer) => !runtime.includes(consumer));
    return {
      key,
      file,
      present: files.has(file),
      directRuntimeConsumers: runtime,
      directTypeOnlyConsumers: typeOnly,
      missingRequiredConsumers,
    };
  });
  return {
    entries,
    missingEngines: entries.filter((entry) => !entry.present).map((entry) => entry.file),
    missingRequiredEdges: entries.flatMap((entry) =>
      entry.missingRequiredConsumers.map((consumer) => ({ engine: entry.file, consumer }))
    ),
  };
}
