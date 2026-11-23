// Extracted from ./rentalPaymentPostingServicePostGroupCore.ts
import { db } from "../../db";
import { propertyMonthlyLedger } from "@shared/schema";
import { inArray } from "drizzle-orm";
import { sumMoney, toMoney } from "../../lib/money";
import { findOrCreateLedgerAccount } from "../../routes/rental/shared";
import { type ErpVoucherLine } from "../accounting/erpVoucherPosting";
import { rentalPaymentVoucherSuffix } from "./rentalPostingIdentity";
import type { rentalPaymentPostingServicePostGroupCoreStep1 } from "./rentalPaymentPostingServicePostGroupCoreStep1";

export async function rentalPaymentPostingServicePostGroupCoreStep3(
  {
    companyId,
    incomeAccountName,
    mod,
    paymentDate,
    groupId,
    post,
    narration,
    line,
    cashAccountId,
    totalAmountStr,
    allocs,
  }: Pick<
    Awaited<ReturnType<typeof rentalPaymentPostingServicePostGroupCoreStep1>>,
    | "companyId"
    | "incomeAccountName"
    | "mod"
    | "paymentDate"
    | "groupId"
    | "post"
    | "narration"
    | "line"
    | "cashAccountId"
    | "totalAmountStr"
    | "allocs"
  >,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
): Promise<number | null> {
  const incomeAccountId = await findOrCreateLedgerAccount(
    tx,
    companyId,
    incomeAccountName,
    "Income",
    "RENT-INC",
    "Indirect Income"
  );

  if (mod === "PROPERTIES") {
    const voucherNum = `RENT-${paymentDate.replace(/-/g, "")}-${rentalPaymentVoucherSuffix(groupId)}`;
    const v = await post({
      voucherNumber: voucherNum,
      voucherType: "Receipt",
      description: narration,
      phase: "payment",
      lines: [
        line(cashAccountId, "debit", totalAmountStr, narration),
        line(incomeAccountId, "credit", totalAmountStr, narration),
      ],
    });

    const landlordLedgerIds = allocs.map((a) => a.ledgerRowId).filter(Boolean) as number[];
    if (landlordLedgerIds.length > 0) {
      await tx
        .update(propertyMonthlyLedger)
        .set({ usedPrepaidAccount: false, usedAdvanceAccount: false })
        .where(inArray(propertyMonthlyLedger.id, landlordLedgerIds));
    }

    return v.id;
  }

  const pd = new Date(paymentDate + "T00:00:00Z");
  const payYear = pd.getUTCFullYear();
  const payMonth = pd.getUTCMonth() + 1;
  const futureAllocs = allocs.filter((a) => a.forYear > payYear || (a.forYear === payYear && a.forMonth > payMonth));
  // Exact: the earned and deferred credits add up to the cash debit to the cent.
  const deferredChunk = sumMoney(futureAllocs.map((a) => a.chunk));
  const earnedChunk = toMoney(totalAmountStr).minus(deferredChunk);

  const voucherNum = `RENT-${paymentDate.replace(/-/g, "")}-${rentalPaymentVoucherSuffix(groupId)}`;
  const lLines: ErpVoucherLine[] = [line(cashAccountId, "debit", totalAmountStr, narration)];
  if (earnedChunk.gt("0.005")) lLines.push(line(incomeAccountId, "credit", earnedChunk.toFixed(2), narration));
  if (deferredChunk.gt("0.005")) {
    const deferredId = await findOrCreateLedgerAccount(
      tx,
      companyId,
      "Deferred Rent Revenue",
      "Liability",
      "DEF-RENT-REV"
    );
    lLines.push(line(deferredId, "credit", deferredChunk.toFixed(2), narration));
    const futureIds = futureAllocs.map((a) => a.ledgerRowId).filter(Boolean) as number[];
    if (futureIds.length > 0) {
      await tx
        .update(propertyMonthlyLedger)
        .set({ usedPrepaidAccount: true })
        .where(inArray(propertyMonthlyLedger.id, futureIds));
    }
  }
  const v = await post({
    voucherNumber: voucherNum,
    voucherType: "Receipt",
    description: narration,
    phase: "payment",
    lines: lLines,
  });

  return v.id;
}
