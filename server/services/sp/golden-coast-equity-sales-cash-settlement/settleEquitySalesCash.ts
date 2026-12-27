import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { isGoldenCoastCompany } from "../golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import {
  GoldenCoastEquitySalesCashRouteError,
  resolveAccounts,
  postingAccounts,
  conservativePayable,
  creditBalance,
  postingDependencies,
} from "./spGoldenCoastEquitySalesCashSettlementCreditBalance";
import {
  goldenCoastEquitySalesCashDigest,
  planGoldenCoastEquitySalesCashSettlement,
  buildGoldenCoastEquitySalesCashPosting,
} from "../../accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement";
import { findReplayedSettlement, conservativeCreditBalance } from "./equitySalesSettlementReplay";
import Decimal from "decimal.js";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import type { GoldenCoastEquitySalesCashInput } from "../../accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlementHelpers";
import type { PostingActor } from "../../accounting";

interface SettleEquitySalesCashInput {
  companyId: number;
  settlement: GoldenCoastEquitySalesCashInput;
  actor: PostingActor;
}

async function lockEquitySettlement(
  tx: DbTransaction,
  { companyId, settlement }: { companyId: number; settlement: GoldenCoastEquitySalesCashInput }
) {
  // Phase 7, Phase 10 and this route all reduce the same GC Sales Cash
  // tracker, so they serialize against the same company locks.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase7:${companyId}`}))`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase10:${companyId}`}))`);
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-equity-sales-cash:${companyId}:${settlement.clientRequestId}`}))`
  );
  if (!(await isGoldenCoastCompany(tx, companyId))) {
    throw new GoldenCoastEquitySalesCashRouteError(
      "Golden Coast account setup is not configured",
      "GC_EQUITY_SALES_CASH_NOT_CONFIGURED",
      409
    );
  }
}

export function settleEquitySalesCash({ companyId, settlement, actor }: SettleEquitySalesCashInput) {
  return db.transaction(async (tx) => {
    await lockEquitySettlement(tx, { companyId, settlement });

    const accounts = await resolveAccounts(tx, companyId);
    const posting = postingAccounts(accounts);
    const settlementDigest = goldenCoastEquitySalesCashDigest({ settlement, accounts: posting });
    const replayed = await findReplayedSettlement(tx, companyId, settlement, posting, settlementDigest);
    if (replayed) {
      const [payableUsd, hassanEquityUsd] = await Promise.all([
        conservativePayable(tx, companyId, accounts.gcSalesCash.id),
        creditBalance(tx, companyId, accounts.hassanEquity.id, accounts.hassanEquity.name),
      ]);
      return {
        replayed: true as const,
        settlement,
        accounts,
        gcSalesCashPayableAfterUsd: payableUsd,
        hassanEquityAfterUsd: new Decimal(hassanEquityUsd).toDecimalPlaces(2).toFixed(2),
        freshStartEquityCreditUsd: new Decimal(settlement.amountUsd).times(2).toFixed(2),
        voucher: replayed.voucher,
        entries: replayed.entries,
      };
    }

    // Keep any concurrent voucher writer from moving either capped balance
    // between the reads and this posting's commit.
    await tx.execute(sql`LOCK TABLE voucher_entries IN SHARE ROW EXCLUSIVE MODE`);

    const [gcSalesCashPayableUsd, hassanEquityCreditBalanceUsd] = await Promise.all([
      conservativePayable(tx, companyId, accounts.gcSalesCash.id, settlement.settlementDate),
      conservativeCreditBalance(
        tx,
        companyId,
        accounts.hassanEquity.id,
        accounts.hassanEquity.name,
        settlement.settlementDate
      ),
    ]);
    const plan = planGoldenCoastEquitySalesCashSettlement({
      settlement,
      gcSalesCashPayableUsd,
      hassanEquityCreditBalanceUsd,
    });
    const request = buildGoldenCoastEquitySalesCashPosting({
      plan,
      accounts: posting,
      settlementDigest,
      actor,
    });
    const posted = await postBalancedVoucherTx(tx, request, postingDependencies);
    return {
      replayed: posted.replayed,
      settlement,
      accounts,
      gcSalesCashPayableAfterUsd: plan.gcSalesCashPayableAfterUsd,
      hassanEquityAfterUsd: plan.hassanEquityAfterUsd,
      freshStartEquityCreditUsd: plan.freshStartEquityCreditUsd,
      voucher: posted.voucher,
      entries: posted.entries,
    };
  });
}
