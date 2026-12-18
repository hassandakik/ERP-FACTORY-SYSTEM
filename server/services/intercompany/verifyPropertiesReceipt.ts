import type { Request } from "express";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { companies, ledgerAccounts, bankAccounts } from "@shared/schema";
import { db } from "../../db";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { ledgerPostingLeafCondition } from "../accounting/postableLedgerAccountPolicy";
import type { getActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";
import { NormalVoucherMirrorError, type NormalVoucherMatch } from "../intercompany/normalVoucherMatching";

// inspect() has already verified the enabled relationship and its single mapped ledger.
export async function verifyPropertiesReceipt(
  match: NormalVoucherMatch,
  companyId: number,
  role: Awaited<ReturnType<typeof getActiveCompanyPermissionContext>>["role"],
  body: Request["body"]
) {
  const target = body.entries?.[0]?.accountId;
  const cash = body.paymentAccountId;
  const refuse = (): never => {
    throw new NormalVoucherMirrorError(
      "IC_LOCAL_RECEIPT",
      "Verify the Properties cash or bank account and linked receivable.",
      422
    );
  };
  if (companyId !== match.sourceCompanyId || !isPrivilegedRole(role)) {
    throw new NormalVoucherMirrorError("IC_LOCAL_RECEIPT_ACCESS", "Properties finance access is required.", 403);
  }
  if (
    match.role !== "source-receipt" ||
    body.voucherType !== "Receipt" ||
    body.intercompanyMirror != null ||
    body.localSupplierVoucher != null ||
    body.optional === true ||
    body.entries?.length !== 1 ||
    body.entries[0].accountType !== "ledger" ||
    !Number.isSafeInteger(target) ||
    !Number.isSafeInteger(cash) ||
    !["ledger", "bank"].includes(body.paymentAccountType) ||
    typeof body.clientRequestId !== "string" ||
    !/^[a-zA-Z0-9._:-]{8,110}$/.test(body.clientRequestId)
  )
    refuse();

  const [company] = await db
    .select({ type: companies.companyType })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true)))
    .limit(1);
  if (company?.type !== "properties") refuse();

  const ledgers = await db
    .select({ id: ledgerAccounts.id, type: ledgerAccounts.accountType })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt),
        ledgerPostingLeafCondition(companyId),
        inArray(ledgerAccounts.id, body.paymentAccountType === "ledger" ? [target, cash] : [target])
      )
    );
  const receivable = ledgers.find((row) => row.id === target);
  if (!receivable || ["Cash", "Bank"].includes(receivable.type)) refuse();
  if (body.paymentAccountType === "ledger") {
    if (!ledgers.some((row) => row.id === cash && row.type === "Cash")) refuse();
  } else {
    const [bank] = await db
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.companyId, companyId),
          eq(bankAccounts.id, cash),
          eq(bankAccounts.active, true),
          isNull(bankAccounts.deletedAt)
        )
      )
      .limit(1);
    if (!bank) refuse();
  }
}
