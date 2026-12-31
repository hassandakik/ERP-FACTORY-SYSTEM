import { hasCompanyRule } from "@shared/companyRules";
import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import { getErpNetPositionAdjustments } from "./erpNetPositionAdjustments";
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import { beiraStockEvidence } from "./beiraStockEvidence";
import type { NetProfitData } from "./NetProfitDetailsTypes";

type ReportCompany = Parameters<typeof showsErpPositionComparison>[0];
export function isLubumbashiErp(company: ReportCompany) {
  return company?.companyType === "erp" && hasCompanyRule(company, "gc_lshi_position");
}

/** Zambia's profit bridge inputs: access cash, sales, returns and the reported unrealized FX (gain less loss). */
function zambiaReconciliation(report: NetProfitData) {
  return {
    accessCash: report.income.accounts.find(({ code }) => code === "ACCCAS")?.value ?? 0,
    salesReturns: report.income.accounts.find(({ code }) => code === "SALES-RETURNS")?.value ?? 0,
    postedSales: report.income.accounts.find(({ code }) => code === "SALES")?.value,
    unrealizedFx: differencePositionMoney(
      report.forUs.accounts.find(({ code }) => code === "FX_UNREALIZED_GAIN")?.value ?? 0,
      report.onUs.accounts.find(({ code }) => code === "FX_UNREALIZED_LOSS")?.value ?? 0
    ),
  };
}

export function buildPositionSummary(data: NetProfitData, selectedCompany: ReportCompany, fromDate?: string) {
  const adjustments = getErpNetPositionAdjustments(data, undefined, fromDate);
  const { onUsTotal, netPos, netPositionLabel, rows } = adjustments;
  const { forUsTotal } = data;
  const isPositive = netPos >= 0;
  const adjustedReport = {
    ...data,
    onUsTotal,
    netPosition: netPos,
    netPositionLabel,
    onUs: {
      ...data.onUs,
      total: onUsTotal,
      accounts: [...data.onUs.accounts, ...rows],
    },
  };
  const grandTotal = forUsTotal + onUsTotal;
  const assetPct = grandTotal > 0 ? (forUsTotal / grandTotal) * 100 : 50;
  const showPositionComparison =
    isLubumbashiErp(selectedCompany) ||
    showsErpPositionComparison(selectedCompany) ||
    (selectedCompany?.companyType === "erp" && hasCompanyRule(selectedCompany, "kinshasa_profit_basis"));

  return { adjustedReport, forUsTotal, onUsTotal, isPositive, netPos, assetPct, showPositionComparison };
}

function companyIncome(data: NetProfitData, selectedCompany: NonNullable<ReportCompany>) {
  return {
    kinshasa: hasCompanyRule(selectedCompany, "kinshasa_profit_basis")
      ? {
          accessCash: data.income.accounts.find(({ code }) => code === "ACCCAS")?.value ?? 0,
          salesReturns: data.income.accounts.find(({ code }) => code === "SALES-RETURNS")?.value ?? 0,
          postedSales: data.income.accounts.find(({ code }) => code === "SALES_REV")?.value ?? 0,
          basis: data.erpReconciliation?.kinshasaBasis,
          exactCost: data.erpReconciliation?.salesInventoryCost,
        }
      : undefined,
    jnahIncome: hasCompanyRule(selectedCompany, "jnah_supplier_history")
      ? {
          accessMoney: data.income.accounts.find(({ code }) => code === "ACCMON")?.value ?? 0,
          salesReturns: data.income.accounts.find(({ code }) => code === "SALES-RETURNS")?.value ?? 0,
        }
      : undefined,
    mali: hasCompanyRule(selectedCompany, "mali_booked_rent") ? { ledgerBasis: data.maliLedgerBasis } : undefined,
  };
}
export function buildProfitReconciliation(
  adjustedReport: NetProfitData,
  selectedCompany: NonNullable<ReportCompany>,
  fromDate?: string,
  toDate?: string
) {
  const data = adjustedReport;
  const { forUsTotal, onUsTotal } = data;
  const zambiaAdjustments =
    selectedCompany?.companyType === "erp" && hasCompanyRule(selectedCompany, "zambia_profit_bridge")
      ? zambiaReconciliation(adjustedReport)
      : undefined;
  const beira = selectedCompany?.companyType === "erp" && hasCompanyRule(selectedCompany, "beira_stock_history");
  const { historicalStockDifference, allTimeEvidence: beiraAllTimeEvidence } = beiraStockEvidence(
    beira,
    fromDate,
    toDate
  );

  return {
    whatWeHave: forUsTotal,
    whatWeOwe: onUsTotal,
    zambiaAdjustments,
    ...companyIncome(data, selectedCompany),
    lubumbashi: isLubumbashiErp(selectedCompany) ? { basis: data.erpReconciliation?.lubumbashiBasis } : undefined,
    historicalStockDifference,
    auditedStockDifferences: beiraAllTimeEvidence,
    assets: adjustedReport.forUs.breakdown,
    liabilities: adjustedReport.onUs.breakdown,
    beiraBasis: data.beiraReconciliationBasis,
    opening: data.periodOpeningNetPosition,
    closing: data.periodClosingNetPosition,
  };
}
