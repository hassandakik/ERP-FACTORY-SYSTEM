import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { sql, and, eq, isNull } from "drizzle-orm";
import { spProfitSplits, ledgerAccounts } from "@shared/schema";
import { Phase11RouteError } from "./salesItemsPeriodActivity";
import { buildPlan } from "../../../routes/sp/golden-coast-monthly-close/spGoldenCoastMonthlyCloseRoutesReadiness";
import Decimal from "decimal.js";
import { GC_MANUAL_PROFIT_SUSPENSE_SUBTYPE } from "../../../routes/sp/shared/spProfitManualCorrections";
import { resultRows } from "../../../lib/queryResult";
import { lockCompany } from "../../../lib/companyLocks";

interface PostProfitCorrectionInput {
  companyId: number;
  periodMonth: string;
  target: string;
  reason: string;
  actorId: string;
  sessionUsername: string | undefined;
  requestUsername: string | undefined;
}

async function postProfitDifference(
  tx: DbTransaction,
  { difference, companyId }: { difference: Decimal; companyId: number }
) {
  // A signed profit difference needs a real counterparty in its closing Journal.
  // This suspense account remains reconcilable as an asset / contra-asset.
  if (!difference.isZero()) {
    const existing = await tx
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          eq(ledgerAccounts.subType, GC_MANUAL_PROFIT_SUSPENSE_SUBTYPE),
          eq(ledgerAccounts.active, true),
          isNull(ledgerAccounts.deletedAt)
        )
      )
      .limit(2);
    if (existing.length > 1) {
      throw new Phase11RouteError("Ambiguous SP profit correction account", "GC_PROFIT_ACCOUNT_AMBIGUOUS", 409);
    }
    if (!existing.length) {
      await tx.insert(ledgerAccounts).values({
        companyId,
        code: "SP-PROFIT-ADJ-SUSPENSE",
        name: "SP Profit Correction Suspense",
        accountType: "Asset",
        subType: GC_MANUAL_PROFIT_SUSPENSE_SUBTYPE,
        openingBalance: "0.00",
        openingBalanceSide: "Dr",
        isHidden: true,
        active: true,
      });
    }
  }
}

export function postProfitCorrection({
  companyId,
  periodMonth,
  target,
  reason,
  actorId,
  sessionUsername,
  requestUsername,
}: PostProfitCorrectionInput) {
  return db.transaction(async (tx) => {
    // Same company lock as the actual Phase 11 close prevents corrections racing splits.
    await lockCompany(tx, "goldenCoastMonthlyClose", companyId);
    const [closed] = await tx
      .select({ id: spProfitSplits.id })
      .from(spProfitSplits)
      .where(and(eq(spProfitSplits.companyId, companyId), eq(spProfitSplits.periodMonth, periodMonth)))
      .limit(1);
    if (closed) {
      throw new Phase11RouteError(
        "This month is finalized and cannot be manually edited",
        "GC_PROFIT_PERIOD_CLOSED",
        409
      );
    }
    const { plan } = await buildPlan(tx, companyId, { periodMonth, clientRequestId: "developer-override" }, false);
    const sourceNet = new Decimal(plan.netProfitLossUsd);
    const difference = new Decimal(target).minus(sourceNet);
    await postProfitDifference(tx, { difference, companyId });
    const row = resultRows(
      await tx.execute(sql`
        INSERT INTO sp_profit_manual_corrections (
          company_id, period_month, target_net_profit, original_net_profit,
          reason, actor_id, actor_name
        ) VALUES (
          ${companyId}, ${periodMonth}, ${target}, ${sourceNet.toFixed(2)},
          ${reason}, ${actorId}, ${String(sessionUsername ?? requestUsername ?? "")}
        )
        RETURNING id
      `)
    )[0];
    return {
      correctionId: Number(row?.id),
      sourceNetProfit: sourceNet.toFixed(2),
      effectiveNetProfit: target,
      difference: difference.toFixed(2),
    };
  });
}
