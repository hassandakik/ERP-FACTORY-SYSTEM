import type { Request } from "express";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { propertiesReceiptAccountsAreValid } from "../../services/intercompany/propertiesReceiptAccounts";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { NormalVoucherMirrorError, type NormalVoucherMatch } from "../../services/intercompany/normalVoucherMatching";

// inspect() has already verified the enabled relationship and its single mapped ledger.
export async function verifyPropertiesReceipt(req: Request, match: NormalVoucherMatch) {
  const { companyId, role } = await getActiveCompanyPermissionContext(req);
  const body = req.body;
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

  const accountsValid = await propertiesReceiptAccountsAreValid({
    companyId,
    receivableLedgerId: target,
    paymentAccountId: cash,
    paymentAccountType: body.paymentAccountType,
  });
  if (!accountsValid) refuse();
}
