// Extracted from ./auth.ts
import { Request, Response, NextFunction } from "express";
import { logDenied } from "./authDenialLog";
import { getClientDate, getTrustedClientDate } from "./lib/dateUtils";
import { CompanyIsolationError, assertRequestCompanyMatchesSession } from "./services/security/companyIsolationPolicy";
import { decideExplicitCompanyScope } from "./services/security/companyRequestScopePolicy";
import { canReadAccountMigrationSource } from "./services/security/accountMigrationRequestPolicy";
import { apiError } from "@shared/i18n/serverMessages";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";

const OWNER_PROTECTED_DELETE_PREFIXES = [
  "/api/accounts",
  "/api/ledger-accounts",
  "/api/bank-accounts",
  "/api/account-groups",
];

export function isOwnerProtectedDeleteRequest(method: string, path: string): boolean {
  const normalizedMethod = method.toUpperCase();
  const normalizedPath = path.toLowerCase();
  const isDeleteRequest =
    normalizedMethod === "DELETE" ||
    (normalizedMethod !== "GET" && normalizedMethod !== "HEAD" && normalizedPath.includes("/bulk-delete"));

  if (!isDeleteRequest) return false;

  const isVoucherDelete = normalizedPath.includes("/voucher");
  const isAccountDelete = OWNER_PROTECTED_DELETE_PREFIXES.some(
    (prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)
  );

  return isVoucherDelete || isAccountDelete;
}

function isDeclaredCrossCompanyAccess(req: Request, role: string | null | undefined): boolean {
  // A route declared for the user's own companies: the access boundary has
  // already held any query or body company to the active one, and checked the
  // user's membership of a company named in the path.
  if (req.routeAccess?.crossCompany.has("authorized-companies")) return true;

  // Account Migration is an intentional cross-company Admin read. The global
  // :companyId guard and the route handler each verify actual user membership
  // before returning accounts. Do not grant the same override to ordinary
  // ledger endpoints or write requests.
  return canReadAccountMigrationSource(req.method, req.path, role);
}

export function authorizeExplicitCompanyScope(req: Request, res: Response): boolean {
  const decision = decideExplicitCompanyScope({
    queryCompanyId: req.query?.companyId,
    bodyCompanyId: (req.body as Record<string, unknown> | undefined)?.companyId,
    pathCompanyId: req.params?.companyId,
  });

  if (decision.kind === "none") return true;

  if (decision.kind === "invalid") {
    res.status(400).json({
      code: "COMPANY_ID_INVALID",
      message: `Invalid companyId in request ${decision.source}.`,
    });
    return false;
  }

  if (decision.kind === "conflict") {
    res.status(400).json({
      code: "COMPANY_ID_CONFLICT",
      message: "All companyId values in the request must match.",
    });
    return false;
  }

  if (req.method === "POST" && req.path === "/api/auth/set-company") {
    return true;
  }

  const userId = req.session.userId;
  const role = req.session.currentRole;

  if (isDeclaredCrossCompanyAccess(req, role)) return true;

  // Developer is the system-wide support/admin role. Its company access is
  // already constrained by the role-specific route policies and canonical
  // company lookups, so it must be able to send an explicit target company
  // when managing roles, locations, ledgers, and other cross-company settings.
  // This restores the intended behavior that was lost during later hardening.
  if (hasRolePermission(role, "system.developer")) return true;

  const companyId = req.session.currentCompanyId ?? null;

  try {
    assertRequestCompanyMatchesSession(
      userId && role && companyId ? { userId, role, companyId } : null,
      decision.companyId
    );
    return true;
  } catch (error) {
    if (!(error instanceof CompanyIsolationError)) throw error;

    logDenied({
      userId: userId ?? null,
      username: req.session.username ?? null,
      role: role ?? null,
      companyId: decision.companyId,
      method: req.method,
      path: req.path,
      reason: error.code,
    });
    res.status(403).json({ code: error.code, message: error.message });
    return false;
  }
}

export function canDelete(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json(apiError("AUTH_REQUIRED"));
  }

  const role = req.user.role;
  const path = req.path;
  const method = req.method;
  const userId = req.session.userId ?? null;
  const username = req.session.username ?? null;
  const companyId = req.session.currentCompanyId ?? null;

  if (hasRolePermission(role, "system.admin")) {
    return next();
  }

  if (hasRolePermission(role, "company.owner")) {
    if (isOwnerProtectedDeleteRequest(method, path)) {
      logDenied({
        userId,
        username,
        role,
        companyId,
        method,
        path,
        reason: "Owner role cannot delete vouchers or accounts",
      });
      return res.status(403).json({ message: "Owners cannot delete vouchers or accounts" });
    }
    return next();
  }

  if (hasRolePermission(role, "pos.terminal")) {
    logDenied({ userId, username, role, companyId, method, path, reason: "POS role cannot delete records" });
    return res.status(403).json({ message: "POS users cannot delete records" });
  }

  if (req.session.canDeleteRecords === true) {
    return next();
  }

  if (hasRolePermission(role, "company.manager")) {
    logDenied({ userId, username, role, companyId, method, path, reason: "Manager without canDeleteRecords flag" });
    return res.status(403).json({ message: "This manager account does not have delete permission" });
  }

  logDenied({
    userId,
    username,
    role,
    companyId,
    method,
    path,
    reason: `Role '${role}' is not permitted to delete records`,
  });
  return res.status(403).json({ message: "You do not have permission to delete records" });
}

export function canModifyDate(dateField: string = "voucherDate") {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !req.user.role) {
      return res.status(401).json(apiError("AUTH_REQUIRED"));
    }

    const role = req.user.role;
    if (hasRolePermission(role, "system.admin")) return next();

    const recordDate: string | undefined = req.body[dateField];
    if (!recordDate) return next();

    // Create Only never backdates or postdates, and cannot widen "today" with a
    // forged X-Client-Date header.
    if (hasRolePermission(role, "restricted.create_only")) {
      if (recordDate !== getTrustedClientDate(req)) {
        return res.status(403).json({ message: "You can only create records for today's date" });
      }
      return next();
    }

    const today = getClientDate(req);
    if (hasRolePermission(role, "pos.terminal")) {
      if (recordDate !== today) {
        return res.status(403).json({ message: "You can only create or modify records for today's date" });
      }
      return next();
    }

    if (hasRolePermission(role, "company.dated_edit_window")) {
      if (recordDate === today) return next();
      const editDays = req.session.daybookEditDays ?? 0;
      if (editDays === 0) {
        return res.status(403).json({ message: "You can only create or modify records for today's date" });
      }
      const todayMs = new Date(today).getTime();
      const recordMs = new Date(recordDate).getTime();
      const diffDays = Math.floor((todayMs - recordMs) / 86_400_000);
      if (diffDays < 0 || diffDays > editDays) {
        return res.status(403).json({ message: `You can only modify records within ${editDays} day(s) of today` });
      }
      return next();
    }

    next();
  };
}
