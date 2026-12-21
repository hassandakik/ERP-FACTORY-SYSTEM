import { customFinancialFields } from "@shared/customFinancialFields";
import { selectedDeleteActionAllowed } from "@shared/customPageActions";
import type { Request, Response } from "express";
import type { AccessControlResource } from "@shared/accessControlV2";
import { customBusinessGrantFor, type CustomBusinessGrant } from "@shared/customBusinessActions";
import { isWithinCustomDeleteWindow } from "@shared/customDeleteWindow";
import { CUSTOM_BASE, type CustomUserType } from "@shared/customUserTypes";
import { db, type DbTransaction } from "../../db";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import type { ActiveCompanyPermissionContext } from "./activeCompanyPermissionContext";
import { assignedType } from "./customUserTypes";
import { customActionAllowed, customRequestReadAllowed, customRequestWriteGrant } from "./customRequestPolicy";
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
  const isRead = readMethod(req.method);
  if (!shouldCheckCustomAccess(context, req, isRead)) return true;
  const assignment = await dependencies.assignedType(db, context.companyId, context.userId);
  if (!assignment) return true;
  req.customFinancialFields = customFinancialFields(assignment.entry);
  if (isRead) return authorizeCustomRead(req, res, assignment.entry);
  return authorizeCustomWrite(req, res, assignment.entry);
}

function readMethod(method: string) {
  return method === "GET" || method === "HEAD";
}

function shouldCheckCustomAccess(context: ActiveCompanyPermissionContext, req: Request, isRead: boolean) {
  return (
    context.role === CUSTOM_BASE && (isRead || isViewOnlyWriteBlocked("View Only", req.method, req.path.toLowerCase()))
  );
}

function authorizeCustomWrite(req: Request, res: Response, entry: CustomUserType) {
  const grants = entry.businessActions;
  const access = req.routeAccess;
  if (grants === undefined) return true;
  const action = customRequestWriteGrant(entry, access);
  if (!action || !customActionAllowed(entry, action, req.body)) {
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
  const assignment = await dependencies.assignedType(tx, input.companyId, input.userId, true);
  const grants = assignment?.entry.businessActions;
  // A delegated request must still have its grant when the record is locked.
  const grant = selectedDeleteGrant(assignment?.entry, grants, input.resource);
  if (
    !assignment ||
    !grant ||
    !customActionAllowed(assignment.entry, grant, undefined) ||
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

function authorizeCustomRead(req: Request, res: Response, entry: CustomUserType): boolean {
  const access = req.routeAccess;
  if (entry.strictDataReads) {
    req.customStrictRead = true;
    res.set("Cache-Control", "private, no-store");
  }
  if (customRequestReadAllowed(entry, access, req.query?.profile)) return true;
  res.status(403).json({
    code: "CUSTOM_DATA_READ_DENIED",
    message: "This user type does not allow this data read.",
  });
  return false;
}

function selectedDeleteGrant(
  entry: CustomUserType | undefined,
  grants: CustomBusinessGrant[] | undefined,
  resource: AccessControlResource
) {
  if (!selectedDeleteActionAllowed(entry?.pageActionSignatures, resource)) return undefined;
  return customBusinessGrantFor(grants ?? [], { resource, action: "delete" });
}
