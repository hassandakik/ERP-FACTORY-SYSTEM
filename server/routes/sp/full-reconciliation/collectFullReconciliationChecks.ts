// Extracted from ./buildFullReconciliation.ts
import { resultRows } from "../../../lib/queryResult";
import { close, loadMigrationEvidence, num, type Surface } from "./spFullReconciliationRoutesLoadMigrationEvidence";
import type { QueryResult } from "pg";

export async function collectFullReconciliationChecks(
  companyId: number,
  {
    stock,
    inventory,
    otw,
    otwAsset,
    otwClearing,
    payable,
    payableCounterparty,
    saleRegister,
    saleVoucherCredits,
    statements,
    statementCounterparty,
    profit,
    saleVoucherHeaders,
    splits,
    openings,
    openingVouchers,
    containers,
    offloadCosts,
    prepaid,
    prepaidPosted,
    parentAgent,
    parentAgentPosted,
  }: ReconciliationEvidence
) {
  const migration = await loadMigrationEvidence(companyId);
  const resolveStockRow = () => resultRows(stock)[0] ?? {};
  const stockRow = resolveStockRow();
  const inventoryRow = resultRows(inventory)[0] ?? {};
  const otwRow = resultRows(otw)[0] ?? {};
  const otwAssetRow = resultRows(otwAsset)[0] ?? {};
  const otwClearingRow = resultRows(otwClearing)[0] ?? {};
  const payableRow = resultRows(payable)[0] ?? {};
  const payableCounterpartyRow = resultRows(payableCounterparty)[0] ?? {};
  const saleRegisterRow = resultRows(saleRegister)[0] ?? {};
  const saleCreditRow = resultRows(saleVoucherCredits)[0] ?? {};
  const statementRow = resultRows(statements)[0] ?? {};
  const statementCounterpartyRow = resultRows(statementCounterparty)[0] ?? {};
  const { profitRow, saleVoucherHeaderRow, splitRow } = compareProfitFields(profit, saleVoucherHeaders, splits);
  const openingRow = resultRows(openings)[0] ?? {};
  const openingVoucherRow = resultRows(openingVouchers)[0] ?? {};
  const containerRow = resultRows(containers)[0] ?? {};
  const offloadCostRow = resultRows(offloadCosts)[0] ?? {};
  const { prepaidRow, prepaidPostedRow, parentRow } = comparePrepaidFields(prepaid, prepaidPosted, parentAgent);
  const parentPostedRow = resultRows(parentAgentPosted)[0] ?? {};

  const stockValue = num(stockRow.value);
  const inventoryValue = num(inventoryRow.value);
  const openOtw = num(otwRow.open_total);
  const otwAssetBalance = num(otwAssetRow.balance);
  const saleRegisterTotal = num(saleRegisterRow.register_total);
  const lineGrossProfit = num(profitRow.gross_profit);
  const lineCost = num(profitRow.cogs);
  const saleVoucherTotal = num(saleVoucherHeaderRow.voucher_total);
  const splitGrossProfit = num(splitRow.gross_profit);
  const openingValue = num(openingRow.opening_value);
  const recordedOffloadCost = num(offloadCostRow.recorded_cost);
  const recomputedOffloadCost = num(offloadCostRow.recomputed_cost);
  const prepaidPaid = num(prepaidRow.paid);
  const prepaidUsed = num(prepaidRow.used);
  const prepaidPostedPaid = num(prepaidPostedRow.paid);
  const prepaidPostedUsed = num(prepaidPostedRow.used);
  const parentChargeTotal = num(parentRow.charge_total);
  const parentPostedTotal = num(parentPostedRow.posted_total);

  const resolveKeyContainerCostsDatabase = () => ({
    key: "container_costs",
    databaseValue: recordedOffloadCost,
    reportValue: recomputedOffloadCost,
    pass:
      close(recordedOffloadCost, recomputedOffloadCost, { absolute: 0.01, relative: 0.001 }) &&
      num(containerRow.status_mismatches) === 0,
    basis:
      "sp_offloads recorded final cost vs container lines at the invoice discount plus landed charges; also fails when an offloaded container is not marked offloaded",
  });
  const surfaces: Surface[] = [
    {
      key: "stock_on_hand",
      databaseValue: stockValue,
      reportValue: inventoryValue,
      pass: close(stockValue, inventoryValue, { absolute: 0.01, relative: 0.01 }),
      basis: "sp_stock_movements remaining value vs ERP inventory value for SP-linked stock items",
    },
    {
      key: "stock_quantity_vs_location_inventory",
      databaseValue: num(stockRow.qty),
      reportValue: num(inventoryRow.qty),
      pass: close(num(stockRow.qty), num(inventoryRow.qty), { absolute: 0.0001 }),
      basis: "sp_stock_movements remaining quantity vs ERP inventory quantity",
    },
    {
      key: "goods_otw_open",
      databaseValue: openOtw,
      reportValue: otwAssetBalance,
      pass: close(openOtw, otwAssetBalance),
      basis: "open sp_containers invoice total vs the Goods OTW (sp_goods_otw) ledger balance",
    },
    {
      // Kept for response compatibility; the canonical supplier-entry check is
      // supplier_statement_control below.
      key: "supplier_statements",
      databaseValue: num(otwClearingRow.balance),
      reportValue: otwAssetBalance,
      pass: close(num(otwClearingRow.balance), otwAssetBalance),
      basis: "Goods OTW Clearing liability vs the Goods OTW asset — compatibility surface for the paired OTW posting",
    },
    {
      key: "supplier_statement_control",
      databaseValue: num(statementRow.balance),
      reportValue: num(statementCounterpartyRow.balance),
      pass: close(num(statementRow.balance), num(statementCounterpartyRow.balance)),
      basis:
        "supplier-tagged voucher-entry net balance vs the non-supplier counterparty entries on those same vouchers",
    },
    {
      // Source-document check for SP sales specifically.
      key: "supplier_payable",
      databaseValue: saleRegisterTotal,
      reportValue: num(saleCreditRow.credited),
      pass: close(saleRegisterTotal, num(saleCreditRow.credited)),
      basis: "posted sp_sales total vs credits to Supplier Cash Payable on exactly those sale vouchers",
    },
    {
      // Full control-account check, including payments and non-sp_sales origins.
      key: "supplier_payable_control",
      databaseValue: num(payableRow.balance),
      reportValue: num(payableCounterpartyRow.balance),
      pass: close(num(payableRow.balance), num(payableCounterpartyRow.balance)),
      basis:
        "complete sp_payable credit-normal balance vs net debit of all non-payable lines on every voucher that touches sp_payable",
    },
    {
      key: "gross_profit",
      databaseValue: lineGrossProfit,
      reportValue: saleVoucherTotal - lineCost,
      pass: close(lineGrossProfit, saleVoucherTotal - lineCost),
      basis:
        "sales_items revenue less cost vs each distinct Sales voucher header counted once less the same item costs",
    },
    {
      key: "profit_split",
      databaseValue: splitGrossProfit,
      reportValue: num(splitRow.recomputed),
      pass: close(splitGrossProfit, num(splitRow.recomputed)),
      basis: "sp_profit_splits stored gross profit vs revenue - COGS - shared charges on the same rows",
    },
    {
      key: "profit_split_allocation",
      databaseValue: splitGrossProfit,
      reportValue: num(splitRow.allocated),
      pass: close(splitGrossProfit, num(splitRow.allocated)),
      basis: "sp_profit_splits gross profit vs our_share + supplier_share allocated out of it",
    },
    {
      key: "opening_balances",
      databaseValue: openingValue,
      reportValue: num(openingVoucherRow.voucher_total),
      pass: close(openingValue, num(openingVoucherRow.voucher_total)),
      basis: "sp_stock_movements source_type 'opening' value vs posted SP-OPNSTK voucher totals",
    },
    resolveKeyContainerCostsDatabase(),
    {
      key: "prepaid_balances",
      databaseValue: prepaidPaid - prepaidUsed,
      reportValue: prepaidPostedPaid - prepaidPostedUsed,
      pass: reconciliationPassed(prepaidPaid, prepaidPostedPaid, prepaidUsed, prepaidPostedUsed, prepaidRow),
      basis:
        "sp_prepaid_charges paid/used register vs debit entries on linked prepaid vouchers and credits on actual offload stock vouchers",
      detail: `register paid/used ${prepaidPaid.toFixed(2)}/${prepaidUsed.toFixed(2)}; accounting paid/used ${prepaidPostedPaid.toFixed(2)}/${prepaidPostedUsed.toFixed(2)}`,
    },
    {
      key: "parent_agent_balances",
      databaseValue: parentChargeTotal,
      reportValue: parentPostedTotal,
      pass: close(parentChargeTotal, parentPostedTotal),
      basis:
        "sp_offload_charges parent_agent total vs credits to Prepaid Expenses inside each offload's own stock voucher",
    },
    {
      key: "migration_balances",
      databaseValue: migration.issueCount,
      reportValue: 0,
      pass: migration.pass,
      evidenceStatus: migration.status,
      basis: "latest real sp_migration_rehearsal_runs evidence evaluated through the Phase 4 final migration verifier",
      detail: migration.detail,
    },
  ];
  const mismatchCount = surfaces.filter((surface) => !surface.pass).length;
  const unavailableCount = surfaces.filter((surface) => surface.evidenceStatus === "UNAVAILABLE").length;
  const buildFullReconciliationChecksResult = () => ({
    status: unavailableCount > 0 ? "NOT_VERIFIED" : mismatchCount === 0 ? "PASS" : "FAIL",
    companyId,
    generatedAt: new Date().toISOString(),
    mismatchCount,
    unavailableCount,
    surfaces,
    summary: {
      stockQty: num(stockRow.qty),
      stockValue,
      goodsOtwOpen: openOtw,
      goodsOtwLedger: otwAssetBalance,
      supplierPayable: num(payableRow.balance),
      supplierStatements: num(statementRow.balance),
      grossProfit: lineGrossProfit,
      openingStockQty: num(openingRow.opening_qty),
      activeOffloadQty: num(offloadCostRow.active_offload_qty),
      prepaidBalance: prepaidPaid - prepaidUsed,
      supplierCount: num(statementRow.supplier_count),
      migrationEvidence: migration.status,
    },
  });
  return buildFullReconciliationChecksResult();
}
function reconciliationPassed(
  prepaidPaid: number,
  prepaidPostedPaid: number,
  prepaidUsed: number,
  prepaidPostedUsed: number,
  prepaidRow: Record<string, unknown>
) {
  return (
    close(prepaidPaid, prepaidPostedPaid) &&
    close(prepaidUsed, prepaidPostedUsed) &&
    close(prepaidPaid - prepaidUsed, prepaidPostedPaid - prepaidPostedUsed) &&
    num(prepaidRow.invalid_count) === 0
  );
}

function compareProfitFields(
  profit: QueryResult<Record<string, unknown>>,
  saleVoucherHeaders: QueryResult<Record<string, unknown>>,
  splits: QueryResult<Record<string, unknown>>
) {
  const profitRow = resultRows(profit)[0] ?? {};
  const saleVoucherHeaderRow = resultRows(saleVoucherHeaders)[0] ?? {};
  const splitRow = resultRows(splits)[0] ?? {};
  return { profitRow, saleVoucherHeaderRow, splitRow };
}

function comparePrepaidFields(
  prepaid: QueryResult<Record<string, unknown>>,
  prepaidPosted: QueryResult<Record<string, unknown>>,
  parentAgent: QueryResult<Record<string, unknown>>
) {
  const prepaidRow = resultRows(prepaid)[0] ?? {};
  const prepaidPostedRow = resultRows(prepaidPosted)[0] ?? {};
  const parentRow = resultRows(parentAgent)[0] ?? {};
  return { prepaidRow, prepaidPostedRow, parentRow };
}

type ReconciliationEvidence = {
  stock: QueryResult<Record<string, unknown>>;
  inventory: QueryResult<Record<string, unknown>>;
  otw: QueryResult<Record<string, unknown>>;
  otwAsset: QueryResult<Record<string, unknown>>;
  otwClearing: QueryResult<Record<string, unknown>>;
  payable: QueryResult<Record<string, unknown>>;
  payableCounterparty: QueryResult<Record<string, unknown>>;
  saleRegister: QueryResult<Record<string, unknown>>;
  saleVoucherCredits: QueryResult<Record<string, unknown>>;
  statements: QueryResult<Record<string, unknown>>;
  statementCounterparty: QueryResult<Record<string, unknown>>;
  profit: QueryResult<Record<string, unknown>>;
  saleVoucherHeaders: QueryResult<Record<string, unknown>>;
  splits: QueryResult<Record<string, unknown>>;
  openings: QueryResult<Record<string, unknown>>;
  openingVouchers: QueryResult<Record<string, unknown>>;
  containers: QueryResult<Record<string, unknown>>;
  offloadCosts: QueryResult<Record<string, unknown>>;
  prepaid: QueryResult<Record<string, unknown>>;
  prepaidPosted: QueryResult<Record<string, unknown>>;
  parentAgent: QueryResult<Record<string, unknown>>;
  parentAgentPosted: QueryResult<Record<string, unknown>>;
};
