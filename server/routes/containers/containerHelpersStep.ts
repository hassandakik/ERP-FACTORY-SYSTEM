import { findLegacyVoucher, findParentVoucher } from "./parentVoucherLookup";
// Extracted from ./containerHelpers.ts: a stage of containerHelpers.
import { findLegacyPoAccount } from "../../services/intercompany/legacyPoAccountIdentity";
import { storage } from "../../storage";
import { assertLegacyPurchasingRepairAllowed } from "../../services/intercompany/propertiesPurchasingPolicy";
import { vouchers, voucherEntries, ledgerAccounts, companies, purchaseOrders } from "@shared/schema";
import { eq, and, or, like, isNull, ne } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import type { DatabaseOrTransaction } from "../../db";
import type { LegacyPoJournalMatch } from "./containerHelpers";

export async function containerHelpersStep({
  verifiedParentCompanyId,
  amountStr,
  poNumbers,
  containerNumber,
  dbOrTx,
  verifiedSubsidiaryCompanyId,
  legacyPoMatch,
  tx,
}: {
  verifiedParentCompanyId: number | undefined;
  amountStr: string;
  poNumbers: string | string[];
  containerNumber: string | undefined;
  dbOrTx: DatabaseOrTransaction;
  verifiedSubsidiaryCompanyId: number | undefined;
  legacyPoMatch: LegacyPoJournalMatch | undefined;
  /** Normally the caller's transaction; only `select` is used, so the pool-bound db also serves. */
  tx: DatabaseOrTransaction;
}) {
  const parentCompanyId = await allowedParent(verifiedParentCompanyId, verifiedSubsidiaryCompanyId, tx);
  if (!parentCompanyId) return { done: true as const, value: { found: false, updated: false, amount: amountStr } };

  const { parentVoucher: initial, nums } = await findParentVoucher(dbOrTx, parentCompanyId, poNumbers, containerNumber);
  let parentVoucher: typeof initial | undefined = initial;
  let recoveredUnnamedLegacy = false;
  // Some older PO imports used a generic JOURNAL-{timestamp} number.
  // Only accept those when BOTH the exact container and this subsidiary's
  // named parent receivable debit are present. A generic journal must never
  // be treated as intercompany based on its amount or date alone.
  if (!parentVoucher && verifiedParentCompanyId && verifiedSubsidiaryCompanyId && containerNumber) {
    parentVoucher = await findLegacyVoucher(dbOrTx, parentCompanyId, verifiedSubsidiaryCompanyId, containerNumber);
  }

  // A subset of historic manual parent journals have no PO/container
  // description or entry narration. Only the original child voucher is
  // allowed to identify one, with exact supplier, day, amount and subsidiary
  // receivable. This never creates a journal or guesses from a total alone.
  if (
    !parentVoucher &&
    verifiedParentCompanyId &&
    verifiedSubsidiaryCompanyId &&
    containerNumber &&
    validLegacyMatch(legacyPoMatch)
  ) {
    const original = toMoney(legacyPoMatch.originalVoucherTotal);
    if (original.gt(0)) {
      const originalAmount = original.toFixed(2);
      const [subsidiary] = await tx
        .select({ name: companies.name })
        .from(companies)
        .where(eq(companies.id, verifiedSubsidiaryCompanyId))
        .limit(1);
      if (subsidiary) {
        const sameValueSiblings = await tx
          .select({ id: purchaseOrders.id })
          .from(purchaseOrders)
          .innerJoin(vouchers, eq(purchaseOrders.voucherId, vouchers.id))
          .where(
            and(
              eq(purchaseOrders.companyId, verifiedSubsidiaryCompanyId),
              ne(purchaseOrders.id, legacyPoMatch.purchaseOrderId),
              eq(purchaseOrders.supplierId, legacyPoMatch.supplierId),
              eq(vouchers.companyId, verifiedSubsidiaryCompanyId),
              isNull(vouchers.deletedAt),
              eq(vouchers.voucherDate, legacyPoMatch.originalVoucherDate),
              eq(vouchers.totalAmount, originalAmount)
            )
          )
          .limit(1);
        const validateSameSiblings = () => {
          if (sameValueSiblings.length) {
            throw new Error(
              `Ambiguous unnamed parent journal for PO ${nums[0]}: another PO has the same supplier, date and amount.`
            );
          }
        };
        validateSameSiblings();

        const account = await findLegacyPoAccount(
          tx,
          verifiedParentCompanyId,
          verifiedSubsidiaryCompanyId,
          "receivable"
        );
        const candidates = account
          ? await tx
              .select({
                id: vouchers.id,
                totalAmount: vouchers.totalAmount,
                receivableAccountId: ledgerAccounts.id,
              })
              .from(vouchers)
              .innerJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
              .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, voucherEntries.ledgerAccountId))
              .where(
                and(
                  eq(vouchers.companyId, verifiedParentCompanyId),
                  isNull(vouchers.deletedAt),
                  like(vouchers.voucherNumber, "JOURNAL-%"),
                  or(isNull(vouchers.description), eq(vouchers.description, "")),
                  eq(vouchers.voucherDate, legacyPoMatch.originalVoucherDate),
                  eq(vouchers.totalAmount, originalAmount),
                  eq(ledgerAccounts.companyId, verifiedParentCompanyId),
                  eq(ledgerAccounts.id, account.id),
                  eq(voucherEntries.debitAmount, originalAmount),
                  eq(voucherEntries.creditAmount, "0")
                )
              )
              .limit(20)
          : [];
        const verified = [] as typeof candidates;
        const verifyJournalCandidates = async () => {
          for (const candidate of candidates) {
            // Two lines are required. A third proves ambiguity, regardless of any further entries.
            const lines = await tx
              .select()
              .from(voucherEntries)
              .where(eq(voucherEntries.voucherId, candidate.id))
              .limit(3);
            if (matchesJournal(lines, candidate.receivableAccountId, legacyPoMatch.supplierId, original)) {
              verified.push(candidate);
            }
          }
        };
        await verifyJournalCandidates();
        const validateCandidates20Verified = () => {
          if (candidates.length >= 20 || verified.length > 1) {
            throw new Error(`Ambiguous unnamed parent journals for PO ${nums[0]}; manual reconciliation required.`);
          }
        };
        validateCandidates20Verified();
        const applyVerified = () => {
          if (verified.length === 1) {
            parentVoucher = verified[0];
            recoveredUnnamedLegacy = true;
          }
        };
        applyVerified();
      }
    }
  }

  return { done: false as const, parentCompanyId, nums, parentVoucher, recoveredUnnamedLegacy };
}

function validLegacyMatch(legacyPoMatch: LegacyPoJournalMatch | undefined): legacyPoMatch is LegacyPoJournalMatch {
  return Boolean(
    legacyPoMatch &&
    Number.isInteger(legacyPoMatch.purchaseOrderId) &&
    legacyPoMatch.purchaseOrderId > 0 &&
    Number.isInteger(legacyPoMatch.supplierId) &&
    legacyPoMatch.supplierId > 0
  );
}

function matchesJournal(
  lines: (typeof voucherEntries.$inferSelect)[],
  accountId: number,
  supplierId: number,
  original: ReturnType<typeof toMoney>
) {
  return (
    lines.length === 2 &&
    lines.every((line) => !line.narration?.trim()) &&
    lines.some(
      (line) =>
        line.ledgerAccountId === accountId &&
        !line.supplierId &&
        toMoney(line.debitAmount).eq(original) &&
        toMoney(line.creditAmount).isZero()
    ) &&
    lines.some(
      (line) =>
        line.supplierId === supplierId &&
        !line.ledgerAccountId &&
        toMoney(line.creditAmount).eq(original) &&
        toMoney(line.debitAmount).isZero()
    )
  );
}

async function allowedParent(
  verifiedParentCompanyId: number | undefined,
  verifiedSubsidiaryCompanyId: number | undefined,
  tx: DatabaseOrTransaction
) {
  // After enrollment no unverified global-parent lookup is safe. Explicit non-enrolled pairs remain supported.
  await assertLegacyPurchasingRepairAllowed(
    verifiedParentCompanyId && verifiedSubsidiaryCompanyId
      ? [verifiedParentCompanyId, verifiedSubsidiaryCompanyId]
      : [],
    tx
  );
  return verifiedParentCompanyId ?? (await storage.getParentCompanyId());
}
