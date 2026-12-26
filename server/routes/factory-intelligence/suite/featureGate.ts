/** Who may open one intelligence feature. The Factory access boundary has already checked the page grant. */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Request, Response } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { FACTORY_INTELLIGENCE_PAGES } from "@shared/factoryAccessPagesIntelligence";
import { factoryPageFeatureEnabled } from "@shared/factoryAccessRegistry";
import {
  type IntelligenceFeatureKey,
  intelligenceFeature,
  intelligenceFlags,
} from "@shared/factoryIntelligence/features";
import { authorizeFactoryPageAccess, sendFactoryAccessDenied } from "../../../lib/factoryAccessControl";
import { errorStatus, getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { ReportQueueFullError } from "../../../services/factory-intelligence/reportCache";
import {
  type IntelligenceActor,
  type IntelligenceState,
  loadIntelligenceState,
} from "../../../services/factory-intelligence/settingsStore";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { requireFactoryReportReadAccess } from "../../../services/security/factoryReportReadAccess";

export interface FeatureAccess {
  companyId: number;
  actor: IntelligenceActor;
  role: string;
  state: IntelligenceState;
  costs: boolean;
  selling: boolean;
}

export const companyOf = (req: Request) => resolveActiveCompanyId(req);

function actorOf(req: Request, userId: string): IntelligenceActor {
  return { userId, username: String((req.user as { username?: string } | undefined)?.username ?? userId) };
}

export function deny(res: Response, status: number, message: string, code: string): null {
  res.status(status).json({ message, code });
  return null;
}

/** The owner dashboard stays closed to Admins until an owner allows it. */
function openToRole(pageKey: string, state: FeatureAccess["state"], role: string): boolean {
  const page = FACTORY_INTELLIGENCE_PAGES.find((entry) => entry.key === pageKey);
  const flags = intelligenceFlags(state.switches, state.config.ownerDashboard.allowAdmins);
  return page !== undefined && factoryPageFeatureEnabled(page, flags, role);
}

export async function requireFeature(
  req: Request,
  res: Response,
  key: IntelligenceFeatureKey
): Promise<FeatureAccess | null> {
  const companyId = companyOf(req);
  if (!companyId) return deny(res, 400, "No Factory company selected", "COMPANY_REQUIRED");
  const reader = await requireFactoryReportReadAccess(req, res, companyId, { wholeCompany: true });
  if (!reader) return null;
  const feature = intelligenceFeature(key);
  const { role, userId } = reader.context;
  const decision = await authorizeFactoryPageAccess(req, feature.pageKey);
  if (!decision.allowed) {
    sendFactoryAccessDenied(res, decision);
    return null;
  }
  const state = await loadIntelligenceState(companyId);
  if (!state.switches[key])
    return deny(res, 403, `${feature.label} is switched off for this factory.`, "FEATURE_DISABLED");
  if (!openToRole(feature.pageKey, state, role))
    return deny(res, 403, "Only an owner can open this page.", "OWNER_ONLY");
  const { costs, selling } = reader.visibility;
  if ((feature.needsCosts && !costs) || (feature.needsSelling && !selling))
    return deny(res, 403, "Costs or selling prices are hidden for your account.", "COSTS_HIDDEN");
  return { companyId, actor: actorOf(req, userId), role, state, costs, selling };
}

/** Settings are for Admin, Owner and Developer of this company, without a location restriction. */
export async function requireSettingsAccess(req: Request, res: Response) {
  const companyId = companyOf(req);
  if (!companyId) return deny(res, 400, "No Factory company selected", "COMPANY_REQUIRED");
  const context = await getActiveCompanyPermissionContext(req);
  if (
    context.companyId !== companyId ||
    !hasRolePermission(context.role, "company.privileged") ||
    context.assignedLocationId !== null
  )
    return deny(res, 403, "Factory administrator access is required.", "ADMIN_REQUIRED");
  return { companyId, actor: actorOf(req, context.userId), role: context.role };
}

export function sendFailure(res: Response, error: unknown) {
  if (res.headersSent) return;
  if (error instanceof ReportQueueFullError) {
    res.set("Retry-After", "5");
    deny(res, 503, "Many reports are running. Try again in a moment.", "BUSY");
    return;
  }
  const status = errorStatus(error);
  if (status >= 500) logger.error("Factory intelligence request failed", { error });
  res
    .status(status)
    .json({ message: status >= 500 ? "The report could not be calculated. Try again." : getErrorMessage(error) });
}
