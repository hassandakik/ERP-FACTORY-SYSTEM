import { readManagementLockState } from "../../services/accounting/managementPeriodLockState";
import type { Request, Response } from "express";

/** The locked management baseline answers its own opening read exactly;
 * returns whether the response was sent. */
export async function sendManagementBaselineOpening(req: Request, res: Response): Promise<boolean> {
  if (req.query.baselineOpening !== "1" || !req.session.currentCompanyId || typeof req.query.toDate !== "string")
    return false;
  const lock = await readManagementLockState(req.session.currentCompanyId);
  if (lock?.lockedThrough !== req.query.toDate || !lock.baseline) return false;
  res.setHeader?.("Cache-Control", "private, no-store");
  res.json({
    ...lock.baseline,
    managementBaseline: { date: lock.lockedThrough, revision: lock.revision },
  });
  return true;
}
