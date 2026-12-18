import {
  runNetProfitPipeline,
  runWithGroupCompanyScope,
  type NetProfitRequest,
  type NetProfitResponse,
} from "./runWithGroupCompanyScope";
import { getDatabaseScopeRuntimeContext } from "../services/security/databaseScopeRuntimeContext";
import { getCompanyRequestRuntimeContext } from "../services/security/companyRequestRuntimeContext";
import {
  differencePositionAccounts,
  differencePositionMoney,
  precedingPositionDay,
} from "@shared/netPositionPeriodMovement";
import type { NetPositionAccount } from "../netPositionHelperModel";
import type { NotInLedgerSection } from "../services/accounting/balances/netPositionParties";

export interface CanonicalErpPosition {
  forUs: { total: number; accounts: NetPositionAccount[] };
  onUs: { total: number; accounts: NetPositionAccount[] };
  netPosition: number;
  netPositionLabel: string;
  notInLedger: NotInLedgerSection;
  // Further report sections the pipeline passes through untyped; the
  // management period lock hashes and checks them.
  income?: unknown;
  expenses?: unknown;
  erpReconciliation?: unknown;
  stockAdjustmentNet?: unknown;
  reportTotalsProvisional?: unknown;
  currencyRevaluation?: unknown;
}

/** The same server pipeline used by the screen and Group Net Position,
 * including live cash/bank FX translation. Caller supplies authorized scope. */
export async function readCanonicalErpNetPosition(
  companyId: number,
  asOf: string | null,
  includeReconciliation = false,
  baselineOpening = false
): Promise<CanonicalErpPosition> {
  let status = 200;
  let payload: unknown;
  const request: NetProfitRequest = {
    method: "GET",
    path: "/api/stats/net-profit",
    session: { currentCompanyId: companyId },
    query: {
      stockAdjustments: "1",
      ...(includeReconciliation ? { reconcile: "1" } : {}),
      ...(baselineOpening ? { baselineOpening: "1" } : {}),
      ...(asOf ? { toDate: asOf } : {}),
    },
  };
  const response: NetProfitResponse = {
    status(code) {
      status = code;
      return response;
    },
    json(body) {
      payload = body;
      return response;
    },
  };
  // Trusted internal callers supply an authorized company; HTTP callers already
  // have a verified request/database scope. Never allow a nested synthetic request
  // to widen either existing boundary. Re-root the pipeline to one active tenant,
  // including for scheduler and other trusted non-HTTP report callers.
  const requestScope = getCompanyRequestRuntimeContext();
  const databaseScope = getDatabaseScopeRuntimeContext();
  if (
    (requestScope && ![requestScope.companyId, ...(requestScope.authorizedCompanyIds ?? [])].includes(companyId)) ||
    (databaseScope?.kind === "tenant" &&
      ![databaseScope.companyId, ...databaseScope.authorizedCompanyIds].includes(companyId))
  ) {
    throw new Error("Canonical ERP Net Position company is outside the authorized scope");
  }
  await runWithGroupCompanyScope(companyId, new Set([companyId]), () => runNetProfitPipeline(request, response));
  const report = payload as CanonicalErpPosition | undefined;
  if (status >= 400 || !isCompleteCanonicalPosition(report)) {
    throw new Error("Canonical ERP Net Position could not be calculated");
  }
  return report;
}

function isCompleteCanonicalPosition(report: CanonicalErpPosition | undefined): report is CanonicalErpPosition {
  return (
    !!report &&
    Array.isArray(report.forUs?.accounts) &&
    Array.isArray(report.onUs?.accounts) &&
    Number.isFinite(report.forUs.total) &&
    Number.isFinite(report.onUs.total) &&
    Number.isFinite(report.netPosition)
  );
}

export async function readCanonicalErpPositionPeriod(
  companyId: number,
  fromDate: string | null,
  toDate: string | null
) {
  if (toDate) precedingPositionDay(toDate);
  if (fromDate && (!toDate || fromDate > toDate)) throw new Error("Invalid Net Position period");
  const closing = await readCanonicalErpNetPosition(companyId, toDate);
  if (!fromDate) return closing;
  const opening = await readCanonicalErpNetPosition(companyId, precedingPositionDay(fromDate), false, true);
  const forUs = {
    total: differencePositionMoney(closing.forUs.total, opening.forUs.total),
    accounts: differencePositionAccounts(closing.forUs.accounts, opening.forUs.accounts),
  };
  const onUs = {
    total: differencePositionMoney(closing.onUs.total, opening.onUs.total),
    accounts: differencePositionAccounts(closing.onUs.accounts, opening.onUs.accounts),
  };
  return {
    ...closing,
    forUs,
    onUs,
    netPosition: differencePositionMoney(closing.netPosition, opening.netPosition),
    netPositionLabel: "Net Position Change (selected period)",
  };
}
