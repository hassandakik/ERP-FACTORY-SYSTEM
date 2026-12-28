import type { NextFunction, Request, Response } from "express";

import { sendHttpError } from "../../lib/httpHandlers";
import { assertCompanyAccess, CompanyAccessError, sendCompanyAccessError } from "../../security/companyAccessBoundary";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";

/**
 * A bale label is looked up in the user's factory, also while another company
 * is open: the handlers read `factoryCompanyId` first. The request's database
 * scope names the open company, so row security would hide the factory's bales
 * and report the label as unknown. Point the scope at the factory instead,
 * once the user's membership there is confirmed.
 */
export async function pinnedFactoryLookupScope(req: Request, res: Response, next: NextFunction) {
  const factoryCompanyId = Number(req.session?.factoryCompanyId);
  const userId = req.session?.userId;
  const scope = getDatabaseScopeRuntimeContext();
  if (!userId || !factoryCompanyId || scope?.kind !== "tenant" || scope.companyId === factoryCompanyId) return next();

  try {
    await assertCompanyAccess(userId, factoryCompanyId);
  } catch (error: unknown) {
    if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
    return sendHttpError(res, error);
  }
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(factoryCompanyId), next);
}
