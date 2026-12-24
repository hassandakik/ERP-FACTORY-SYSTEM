import { moneyString } from "../../../lib/money";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import type { CentralPostingRequest, PostingActor } from "../centralPostingEngine";
import { buildGenericVoucherPostingRequest } from "../genericVoucherPosting";
import { GOLDEN_COAST_PHASE11_SOURCE_TYPE } from "../shared/goldenCoastCloseIdentity";
import {
  GoldenCoastPhase11CloseError,
  parseMonth,
  type GoldenCoastPhase11CloseInput,
  type GoldenCoastPhase11ClosePlan,
} from "./goldenCoastMonthlyCloseHelpers";
export {
  GoldenCoastPhase11CloseError,
  planGoldenCoastPhase11MonthlyClose,
  type GoldenCoastPhase11CloseInput,
  type GoldenCoastPhase11ClosePlan,
} from "./goldenCoastMonthlyCloseHelpers";

export { GOLDEN_COAST_PHASE11_SOURCE_TYPE } from "../shared/goldenCoastCloseIdentity";
export const GOLDEN_COAST_PHASE11_SPLIT_PCT = "50.00";
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]+$/;

export interface GoldenCoastPhase11Accounts {
  salesAccountId: number;
  cogsAccountId: number;
  sharedChargesAccountId: number | null;
  correctionSuspenseAccountId?: number | null;
  profitPendingDistributionAccountId: number;
  freshStartEquityAccountId: number;
  hassanEquityAccountId: number;
}

function positiveId(value: unknown, field: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new GoldenCoastPhase11CloseError(`${field} must be a positive integer`);
  return id;
}

export function parseGoldenCoastPhase11CloseInput(input: {
  companyId: number;
  body: unknown;
}): GoldenCoastPhase11CloseInput {
  const companyId = positiveId(input.companyId, "companyId");
  if (!input.body || typeof input.body !== "object" || Array.isArray(input.body)) {
    throw new GoldenCoastPhase11CloseError("A Phase 11 monthly close request body is required");
  }
  const body = input.body as Record<string, unknown>;
  const { periodMonth } = parseMonth(body.periodMonth);
  const clientRequestId = typeof body.clientRequestId === "string" ? body.clientRequestId.trim() : "";
  if (!clientRequestId || clientRequestId.length > 64 || !REQUEST_ID_PATTERN.test(clientRequestId)) {
    throw new GoldenCoastPhase11CloseError("clientRequestId must be 1-64 supported characters");
  }
  const reference =
    typeof body.reference === "string" && body.reference.trim() ? body.reference.trim().slice(0, 200) : null;
  return { companyId, periodMonth, clientRequestId, reference };
}

export function goldenCoastPhase11CloseDigest(input: {
  plan: GoldenCoastPhase11ClosePlan;
  accounts: GoldenCoastPhase11Accounts;
}): string {
  return createHash("sha256")
    .update(JSON.stringify({ plan: input.plan, accounts: input.accounts, splitPct: GOLDEN_COAST_PHASE11_SPLIT_PCT }))
    .digest("hex")
    .slice(0, 32);
}

export function goldenCoastPhase11IdempotencyKey(companyId: number, periodMonth: string): string {
  return `${GOLDEN_COAST_PHASE11_SOURCE_TYPE}:${positiveId(companyId, "companyId")}:${parseMonth(periodMonth).periodMonth}`;
}

export function buildGoldenCoastPhase11MonthlyClosePosting(input: {
  plan: GoldenCoastPhase11ClosePlan;
  accounts: GoldenCoastPhase11Accounts;
  digest: string;
  actor?: PostingActor;
}): CentralPostingRequest {
  const { plan, accounts } = input;
  const revenue = new Decimal(plan.totalRevenueUsd);
  const cogs = new Decimal(plan.totalCogsUsd);
  const shared = new Decimal(plan.totalSharedChargesUsd);
  const adjustment = new Decimal(plan.manualAdjustmentUsd || "0");
  const net = new Decimal(plan.netProfitLossUsd);
  const description = releaseDebtEnglish(`Golden Coast monthly 50/50 close — ${plan.periodMonth}`);
  const entries: Parameters<typeof buildGenericVoucherPostingRequest>[0]["entries"] = [];

  if (revenue.gt(0)) {
    entries.push({
      ledgerAccountId: accounts.salesAccountId,
      debitAmount: moneyString(revenue),
      creditAmount: "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.profitPendingDistributionAccountId,
      debitAmount: "0",
      creditAmount: moneyString(revenue),
      narration: description,
    });
  } else if (revenue.lt(0)) {
    const contraRevenue = revenue.abs();
    entries.push({
      ledgerAccountId: accounts.profitPendingDistributionAccountId,
      debitAmount: moneyString(contraRevenue),
      creditAmount: "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.salesAccountId,
      debitAmount: "0",
      creditAmount: moneyString(contraRevenue),
      narration: description,
    });
  }
  if (cogs.gt(0)) {
    entries.push({
      ledgerAccountId: accounts.profitPendingDistributionAccountId,
      debitAmount: moneyString(cogs),
      creditAmount: "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.cogsAccountId,
      debitAmount: "0",
      creditAmount: moneyString(cogs),
      narration: description,
    });
  } else if (cogs.lt(0)) {
    const contraCogs = cogs.abs();
    entries.push({
      ledgerAccountId: accounts.cogsAccountId,
      debitAmount: moneyString(contraCogs),
      creditAmount: "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.profitPendingDistributionAccountId,
      debitAmount: "0",
      creditAmount: moneyString(contraCogs),
      narration: description,
    });
  }
  if (!shared.isZero()) {
    if (!accounts.sharedChargesAccountId)
      throw new GoldenCoastPhase11CloseError(
        "Shared Charges account is required when monthly shared charges are non-zero",
        "GC_PHASE11_ACCOUNT_INVALID"
      );
    if (shared.gt(0)) {
      entries.push({
        ledgerAccountId: accounts.profitPendingDistributionAccountId,
        debitAmount: moneyString(shared),
        creditAmount: "0",
        narration: description,
      });
      entries.push({
        ledgerAccountId: accounts.sharedChargesAccountId,
        debitAmount: "0",
        creditAmount: moneyString(shared),
        narration: description,
      });
    } else {
      const contraShared = shared.abs();
      entries.push({
        ledgerAccountId: accounts.sharedChargesAccountId,
        debitAmount: moneyString(contraShared),
        creditAmount: "0",
        narration: description,
      });
      entries.push({
        ledgerAccountId: accounts.profitPendingDistributionAccountId,
        debitAmount: "0",
        creditAmount: moneyString(contraShared),
        narration: description,
      });
    }
  }

  // An approved profit difference must have a real, balanced ledger counterpart:
  // the suspense debit/credit remains auditable until its underlying economics
  // are reconciled. No POS sales/costs are rewritten by this correction.

  addCloseAdjustment(adjustment, accounts, entries, description);

  if (net.gt(0)) {
    entries.push({
      ledgerAccountId: accounts.profitPendingDistributionAccountId,
      debitAmount: moneyString(net),
      creditAmount: "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.freshStartEquityAccountId,
      debitAmount: "0",
      creditAmount: moneyString(new Decimal(plan.freshStartShareUsd)),
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.hassanEquityAccountId,
      debitAmount: "0",
      creditAmount: moneyString(new Decimal(plan.hassanShareUsd)),
      narration: description,
    });
  } else if (net.lt(0)) {
    const loss = net.abs();
    entries.push({
      ledgerAccountId: accounts.freshStartEquityAccountId,
      debitAmount: moneyString(new Decimal(plan.freshStartShareUsd).abs()),
      creditAmount: "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.hassanEquityAccountId,
      debitAmount: moneyString(new Decimal(plan.hassanShareUsd).abs()),
      creditAmount: "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.profitPendingDistributionAccountId,
      debitAmount: "0",
      creditAmount: moneyString(loss),
      narration: description,
    });
  }

  const posting = buildGenericVoucherPostingRequest({
    companyId: plan.companyId,
    clientRequestId: plan.clientRequestId,
    voucher: {
      voucherNumber: `GC-MC-C${plan.companyId}-${plan.periodMonth.replace("-", "")}`,
      voucherType: "Journal",
      voucherDate: plan.periodEnd,
      description,
      currency: "USD",
    },
    entries,
    exchangeRate: null,
    actor: input.actor,
  });

  return {
    ...posting.request,
    source: {
      sourceType: GOLDEN_COAST_PHASE11_SOURCE_TYPE,
      sourceId: `month:${plan.periodMonth}:${input.digest}`,
      idempotencyKey: goldenCoastPhase11IdempotencyKey(plan.companyId, plan.periodMonth),
    },
  };
}

function addCloseAdjustment(
  adjustment: Decimal,
  accounts: GoldenCoastPhase11Accounts,
  entries: Record<string, unknown>[],
  description: `Golden Coast monthly 50/50 close \u2014 ${string}`
) {
  if (!adjustment.isZero()) {
    if (!accounts.correctionSuspenseAccountId) {
      throw new GoldenCoastPhase11CloseError(
        "Manual profit correction suspense ledger is not configured",
        "GC_PHASE11_ACCOUNT_INVALID"
      );
    }
    const amount = moneyString(adjustment.abs());
    entries.push({
      ledgerAccountId: accounts.correctionSuspenseAccountId,
      debitAmount: adjustment.gt(0) ? amount : "0",
      creditAmount: adjustment.lt(0) ? amount : "0",
      narration: description,
    });
    entries.push({
      ledgerAccountId: accounts.profitPendingDistributionAccountId,
      debitAmount: adjustment.lt(0) ? amount : "0",
      creditAmount: adjustment.gt(0) ? amount : "0",
      narration: description,
    });
  }
}
