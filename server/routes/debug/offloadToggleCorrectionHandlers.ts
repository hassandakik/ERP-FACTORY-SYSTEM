import type { Request, Response } from "express";
import { db } from "../../db";
import { getClientDate } from "../../lib/dateUtils";
import type { CompanyAccessContext } from "../../security/companyAccessBoundary";
import { correctClosedOffloadCostTx } from "../../services/containers/closedOffloadCostCorrection";
import { runLinkedReceiptCorrection } from "../../services/intercompany/runLinkedReceiptCorrection";

type ToggleAccess = Pick<CompanyAccessContext, "activeCompanyId" | "role">;

/** The dated management cost correction of a closed offload or linked receipt
 * charge; it never combines with an optional toggle or linked receipt change. */
export async function sendManagementCostCorrection(
  req: Request,
  res: Response,
  access: ToggleAccess,
  offloadId: number
) {
  if (req.body.linkedReceipt || req.body.optional != null)
    return res.status(400).json({ message: "Choose only the dated cost correction." });
  const result = await db.transaction((tx) =>
    correctClosedOffloadCostTx(tx, {
      ...req.body.managementCostCorrection,
      companyId: access.activeCompanyId,
      offloadId,
      actor: {
        userId: String(req.session.userId),
        username: req.session.username || "unknown",
        role: access.role,
      },
    })
  );
  return res.json(result);
}

/** Suspends, restores or re-dates a linked destination receipt (negative offload ID). */
export async function sendLinkedReceiptCorrection(
  req: Request,
  res: Response,
  access: ToggleAccess,
  offloadId: number,
  requestId: string | null | undefined
) {
  // An operator can disable new linked corrections without changing
  // the existing authorization, lifecycle, or read projection.
  if (process.env.LINKED_RECEIPT_CORRECTION_ENABLED === "0") {
    return res.status(409).json({ message: "Linked receipt corrections have not been activated" });
  }
  const linked = req.body.linkedReceipt;
  if (!linked || !requestId || !req.session.userId || (linked.action === "correct-date") !== !!linked.postingDate) {
    return res.status(422).json({ message: "Select the correction, date if required, and a reason" });
  }
  const outcome = await runLinkedReceiptCorrection(
    { ...linked, receiptId: -offloadId, requestKey: requestId, currentDay: getClientDate(req) },
    {
      initiatingCompanyId: Number(access.activeCompanyId),
      actorUserId: String(req.session.userId),
      actorRole: access.role,
    }
  );
  return res.json({
    ...outcome.value,
    replayed: outcome.replayed,
    optional: outcome.value.state === "suspended",
  });
}
