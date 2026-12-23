import { vouchers, voucherEntries, ledgerAccounts, companies } from "@shared/schema";
import { eq, and, or, sql, like, isNull } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { findLegacyPoAccount } from "../../services/intercompany/legacyPoAccountIdentity";

export async function findParentVoucher(
  dbOrTx: DatabaseOrTransaction,
  parentCompanyId: number,
  poNumbers: string | string[],
  containerNumber: string | undefined
) {
  const { nums, patternClause } = parentVoucherPattern(poNumbers);
  // Locate the parent INTERCO voucher for this specific container.
  // Two description formats exist depending on which creation path was used:
  //   A) Container-based:  description starts with the container number
  //      e.g. "CAJU5262333 EUROGULF"
  //   B) PO-based:         description is generic "Inter-company credit: …"
  //      but the entry NARRATION contains "- Container EMCU7265605"
  // We try format A first (description LIKE), then fall back to format B
  // (entry narration LIKE) so both paths are handled.
  let parentVoucher: { id: number; totalAmount: string | null } | undefined;
  if (containerNumber) {
    // Format A: container number in description
    const [byDesc] = await dbOrTx
      .select({ id: vouchers.id, totalAmount: vouchers.totalAmount })
      .from(vouchers)
      .where(
        and(
          eq(vouchers.companyId, parentCompanyId),
          isNull(vouchers.deletedAt),
          patternClause,
          like(vouchers.description, `%${containerNumber}%`)
        )
      )
      .limit(1);
    if (byDesc) {
      parentVoucher = byDesc;
    } else {
      // Format B: container number in entry narration
      const [byNarration] = await dbOrTx
        .select({ id: vouchers.id, totalAmount: vouchers.totalAmount })
        .from(vouchers)
        .innerJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
        .where(
          and(
            eq(vouchers.companyId, parentCompanyId),
            isNull(vouchers.deletedAt),
            patternClause,
            like(voucherEntries.narration, `%${containerNumber}%`)
          )
        )
        .limit(1);
      parentVoucher = byNarration;
    }
  } else {
    const [byPo] = await dbOrTx
      .select({ id: vouchers.id, totalAmount: vouchers.totalAmount })
      .from(vouchers)
      .where(and(eq(vouchers.companyId, parentCompanyId), isNull(vouchers.deletedAt), patternClause))
      .limit(1);
    parentVoucher = byPo;
  }

  return { parentVoucher, nums };
}
export async function findLegacyVoucher(
  dbOrTx: DatabaseOrTransaction,
  parentCompanyId: number,
  verifiedSubsidiaryCompanyId: number,
  containerNumber: string
) {
  const [subsidiary] = await dbOrTx
    .select({ name: companies.name })
    .from(companies)
    .where(eq(companies.id, verifiedSubsidiaryCompanyId))
    .limit(1);
  if (subsidiary) {
    const account = await findLegacyPoAccount(dbOrTx, parentCompanyId, verifiedSubsidiaryCompanyId, "receivable");
    const matchingLegacy = account
      ? await loadMatchingLegacy(dbOrTx, parentCompanyId, containerNumber, account.id)
      : [];
    if (matchingLegacy.length > 1) {
      throw new Error(
        `Multiple legacy parent journals match container ${containerNumber}; reconcile them before editing.`
      );
    }
    return matchingLegacy[0];
  }
}
async function loadMatchingLegacy(
  dbOrTx: DatabaseOrTransaction,
  parentCompanyId: number,
  containerNumber: string,
  parentCreditAccountId: number
) {
  return await dbOrTx
    .select({ id: vouchers.id, totalAmount: vouchers.totalAmount })
    .from(vouchers)
    .innerJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .innerJoin(ledgerAccounts, eq(voucherEntries.ledgerAccountId, ledgerAccounts.id))
    .where(
      and(
        eq(vouchers.companyId, parentCompanyId),
        isNull(vouchers.deletedAt),
        like(vouchers.voucherNumber, "JOURNAL-%"),
        like(vouchers.description, `%${containerNumber}%`),
        eq(ledgerAccounts.companyId, parentCompanyId),
        eq(ledgerAccounts.id, parentCreditAccountId),
        sql`${voucherEntries.debitAmount} > 0`
      )
    )
    .limit(2);
}

function parentVoucherPattern(poNumbers: string | string[]) {
  const nums = Array.isArray(poNumbers) ? poNumbers.filter(Boolean) : [poNumbers];

  // Build OR condition across all provided PO number patterns.
  // Three naming conventions exist depending on which creation path was used:
  //   INTERCO-PARENT-{n}-{ts}  — storage.ts / adminRoutes.ts
  //   INTERCO-{n}-{ts}         — adminRoutes.ts (older path)
  //   IC-{childCompanyId}-{n}-{ts} — importRoutes.ts (container import flow)
  const likeConditions = nums.flatMap((n) => [
    like(vouchers.voucherNumber, `INTERCO-PARENT-${n}-%`),
    like(vouchers.voucherNumber, `INTERCO-${n}-%`),
    // The live PO importer writes IC-PO-2024-290-{timestamp}; this
    // format was missing from the edit lookup (Beira/Mali regression).
    like(vouchers.voucherNumber, `IC-${n}-%`),
    like(vouchers.voucherNumber, `IC-%-${n}-%`),
  ]);
  const patternClause = likeConditions.length === 1 ? likeConditions[0] : or(...likeConditions);

  return { nums, patternClause };
}

export async function unnamedParentJournals(
  tx: DatabaseOrTransaction,
  verifiedParentCompanyId: number,
  verifiedSubsidiaryCompanyId: number,
  originalVoucherDate: string,
  originalAmount: string
) {
  const account = await findLegacyPoAccount(tx, verifiedParentCompanyId, verifiedSubsidiaryCompanyId, "receivable");
  return account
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
            eq(vouchers.voucherDate, originalVoucherDate),
            eq(vouchers.totalAmount, originalAmount),
            eq(ledgerAccounts.companyId, verifiedParentCompanyId),
            eq(ledgerAccounts.id, account.id),
            eq(voucherEntries.debitAmount, originalAmount),
            eq(voucherEntries.creditAmount, "0")
          )
        )
        .limit(20)
    : [];
}
