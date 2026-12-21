import type { Request, Response } from "express";
import type { AccessControlResource } from "@shared/accessControlV2";
import { customBusinessGrantFor, verifiedCustomAction } from "@shared/customBusinessActions";
import { isWithinCustomDeleteWindow } from "@shared/customDeleteWindow";
import { CUSTOM_BASE } from "@shared/customUserTypes";
import { db, type DbTransaction } from "../../db";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import type { ActiveCompanyPermissionContext } from "./activeCompanyPermissionContext";
import { assignedType } from "./customUserTypes";
import { customPartyActionAllowed } from "./customPartyActionPolicy";
import { isViewOnlyWriteBlocked } from "./viewOnlyWritePolicy";

declare global {
  namespace Express {
    interface Request {
      customVerifiedCreate?: true;
      customVerifiedDelete?: true;
    }
  }
}

/**
 * Deny-only policy evaluated inside the existing company access boundary.
 * Transport exceptions are identical to the hardened View Only boundary.
 * Missing grants/unknown actions cannot be used to bypass a restriction.
 */
const defaultDependencies = { assignedType, companyBusinessDate };
type ActionDependencies = typeof defaultDependencies;

export async function enforceCustomBusinessAction(
  req: Request,
  res: Response,
  context: ActiveCompanyPermissionContext,
  dependencies: ActionDependencies = defaultDependencies
): Promise<boolean> {
  if (context.role !== CUSTOM_BASE || !isViewOnlyWriteBlocked("View Only", req.method, req.path.toLowerCase())) {
    return true;
  }
  const assignment = await dependencies.assignedType(db, context.companyId, context.userId);
  const grants = assignment?.entry.businessActions;
  if (!assignment || grants === undefined) return true;
  const access = req.routeAccess;
  const action = access && verifiedCustomAction(access.ruleIds, access.methodFallback);
  if (
    !action ||
    !customBusinessGrantFor(grants, action) ||
    !customPartyActionAllowed(assignment.entry, action, req.body)
  ) {
    res
      .status(403)
      .json({ code: "CUSTOM_BUSINESS_ACTION_DENIED", message: "This user type does not allow this action." });
    return false;
  }
  markVerifiedRequest(req, action.action);
  return true;
}

export class CustomDeleteWindowRefusal extends Error {
  readonly code = "CUSTOM_DELETE_WINDOW_DENIED";
}

/** Call only after locking the actual record, inside its mutation transaction. */
export async function assertCustomRecordDeletion(
  tx: DbTransaction,
  input: { companyId: number; userId: string; resource: AccessControlResource; recordDate: string | null },
  dependencies: ActionDependencies = defaultDependencies
): Promise<void> {
  const assignment = await dependencies.assignedType(tx, input.companyId, input.userId);
  const grants = assignment?.entry.businessActions;
  // A delegated request must still have its grant when the record is locked.
  const grant = customBusinessGrantFor(grants ?? [], { resource: input.resource, action: "delete" });
  if (
    !assignment ||
    !grant ||
    !customPartyActionAllowed(assignment.entry, grant, undefined) ||
    grant.days === undefined ||
    !isWithinCustomDeleteWindow(
      grant.days,
      input.recordDate,
      await dependencies.companyBusinessDate(input.companyId, tx)
    )
  ) {
    throw new CustomDeleteWindowRefusal("This record is outside your user type's permitted deletion window.");
  }
}

function markVerifiedRequest(req: Request, action: string) {
  if (action === "create") req.customVerifiedCreate = true;
  if (action === "delete") req.customVerifiedDelete = true;
}
