import type { Request } from "express";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { phase9PaymentFollowUpCaptureActive } from "../../edge/paymentOutbox";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import type { NormalVoucherMatch } from "../../services/intercompany/normalVoucherMatching";
import {
  reclassifyExistingReceipt,
  refuseReceiptReclassification as refuse,
} from "../../services/intercompany/reclassifyExistingReceiptTx";

/** Correct an already recorded local receipt, not a new or mirrored transfer.
 * The original cash line and header never change, and no voucher is inserted.
 */
export async function reclassifyExistingIntercompanyReceipt(
  req: Request,
  voucherId: number,
  match: NormalVoucherMatch
) {
  const access = await getActiveCompanyPermissionContext(req);
  const companyId = access.companyId;
  const body = req.body;
  if (
    match.role !== "source-receipt" ||
    companyId !== match.sourceCompanyId ||
    !isPrivilegedRole(access.role) ||
    phase9PaymentFollowUpCaptureActive() ||
    body.intercompanyMirror != null ||
    body.optional === true ||
    body.voucherType !== "Receipt" ||
    body.paymentAccountType !== "ledger" ||
    body.entries?.length !== 1 ||
    body.entries[0]?.accountType !== "ledger" ||
    (body.currency || "USD") !== "USD"
  )
    refuse();

  const result = await reclassifyExistingReceipt({
    voucherId,
    companyId,
    match,
    body,
    actor: { userId: access.userId, username: req.session.username || "unknown" },
  });
  notifyErpCommitted(
    "ERP_VOUCHER_UPDATED",
    companyId,
    "voucher",
    voucherId,
    access.userId,
    result.voucher.voucherNumber,
    "ERP receipt credit account corrected"
  );
  return result;
}
