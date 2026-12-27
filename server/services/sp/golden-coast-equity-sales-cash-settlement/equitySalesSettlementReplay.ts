import { and, eq, isNull } from "drizzle-orm";
import Decimal from "decimal.js";
import { accountingPostingRequests, voucherEntries, vouchers } from "@shared/schema";
import {
  conservativeCreditBalanceUsd,
  goldenCoastEquitySalesCashIdempotencyKey,
  goldenCoastEquitySalesCashSourceId,
  type GoldenCoastEquitySalesCashAccounts,
  type GoldenCoastEquitySalesCashInput,
} from "../../accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement";
import type { DbLike } from "../golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import {
  GoldenCoastEquitySalesCashRouteError,
  creditBalance,
  type DatabaseTransaction,
} from "./spGoldenCoastEquitySalesCashSettlementCreditBalance";
import { z } from "zod";
import type { RequestSchemas } from "../../../lib/validateRequest";
import { amountish, spWriteFields } from "../../../routes/sp/request-schemas/spRequestSchemas";

/**
 * Reads both balances the conservative ceiling needs. The rule itself lives in
 * `conservativeCreditBalanceUsd` so it can be unit tested; callers hold the
 * voucher-entries lock across both reads.
 */
export async function conservativeCreditBalance(
  conn: DbLike,
  companyId: number,
  accountId: number,
  accountLabel: string,
  cutoffDate?: string
): Promise<string> {
  const dated = await creditBalance(conn, companyId, accountId, accountLabel, cutoffDate);
  const allPosted = await creditBalance(conn, companyId, accountId, accountLabel);
  return conservativeCreditBalanceUsd(dated, allPosted);
}

function amountEquals(left: unknown, right: string): boolean {
  try {
    return new Decimal(String(left ?? "0")).equals(new Decimal(right));
  } catch {
    return false;
  }
}

async function loadVoucherEntries(tx: DatabaseTransaction, voucherId: number) {
  return tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
}

export async function findReplayedSettlement(
  tx: DatabaseTransaction,
  companyId: number,
  settlement: GoldenCoastEquitySalesCashInput,
  accounts: GoldenCoastEquitySalesCashAccounts,
  settlementDigest: string
) {
  const idempotencyKey = goldenCoastEquitySalesCashIdempotencyKey(companyId, settlement.clientRequestId);
  const [marker] = await tx
    .select({ voucherId: accountingPostingRequests.voucherId, sourceId: accountingPostingRequests.sourceId })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, idempotencyKey)
      )
    )
    .limit(1);
  if (!marker) return null;

  const expectedSourceId = goldenCoastEquitySalesCashSourceId(settlementDigest);
  if (String(marker.sourceId ?? "") !== expectedSourceId) {
    throw new GoldenCoastEquitySalesCashRouteError(
      "clientRequestId was already used for a different equity settlement payload",
      "GC_EQUITY_SALES_CASH_IDEMPOTENCY_CONFLICT",
      409
    );
  }

  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(
      and(eq(vouchers.id, Number(marker.voucherId)), eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt))
    )
    .limit(1);
  if (!voucher) {
    throw new GoldenCoastEquitySalesCashRouteError(
      "The equity settlement idempotency marker references a missing or deleted voucher",
      "GC_EQUITY_SALES_CASH_IDEMPOTENCY_INCONSISTENT",
      409
    );
  }

  const entries = await loadVoucherEntries(tx, Number(voucher.id));
  const freshStartCreditUsd = new Decimal(settlement.amountUsd).times(2).toFixed(2);
  if (entries.length !== 3 || !amountEquals(voucher.totalAmount, freshStartCreditUsd)) {
    throw new GoldenCoastEquitySalesCashRouteError(
      "The persisted equity settlement voucher no longer matches its idempotency marker",
      "GC_EQUITY_SALES_CASH_IDEMPOTENCY_INCONSISTENT",
      409
    );
  }

  const debitOn = (accountId: number) =>
    entries.some(
      (entry) =>
        Number(entry.ledgerAccountId ?? 0) === accountId &&
        amountEquals(entry.debitAmount, settlement.amountUsd) &&
        amountEquals(entry.creditAmount, "0")
    );
  const freshStartCredit = entries.some(
    (entry) =>
      Number(entry.ledgerAccountId ?? 0) === accounts.freshStartEquityAccountId &&
      amountEquals(entry.creditAmount, freshStartCreditUsd) &&
      amountEquals(entry.debitAmount, "0")
  );
  if (!debitOn(accounts.gcSalesCashAccountId) || !debitOn(accounts.hassanEquityAccountId) || !freshStartCredit) {
    throw new GoldenCoastEquitySalesCashRouteError(
      "The persisted equity settlement voucher entries no longer match the requested routing",
      "GC_EQUITY_SALES_CASH_IDEMPOTENCY_INCONSISTENT",
      409
    );
  }
  return { voucher, entries };
}

// Read by parseGoldenCoastEquitySalesCashInput and actorFromRequest.
export const equitySalesCashSettlementInput = {
  body: z.strictObject({
    ...spWriteFields,
    settlementDate: z.string().optional(),
    amountUsd: amountish.optional(),
    reference: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;
