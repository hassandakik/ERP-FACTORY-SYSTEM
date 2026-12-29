/**
 * Authorizes API and private Factory label images using config/route-access-manifest.json.
 *
 * For each request it
 *   1. resolves the declared rule (no rule -> 404; nothing undeclared is served),
 *   2. binds the request to its company and opens the tenant database scope,
 *   3. checks the caller's role in that company (the route's own requireRole
 *      first, before any policy can look a record up),
 *   4. checks every required permission key,
 *   5. runs the named policy resolvers the rule lists,
 * and only then lets the route's own handler chain run.
 *
 * It replaces the per-prefix module/action/export permission mounts, the
 * operational-permission, privileged-maintenance and tenant-isolation
 * middlewares, and the scattered scope guards that each re-derived "what does
 * this URL need" from their own path tables.
 *
 * What it deliberately leaves in place:
 *   - Authentication. Signed-out requests pass through so the route's
 *     requireAuth returns the canonical 401 and session-validity checks run
 *     exactly once.
 *   - CSRF, rate limits, row-level security, transaction company assertions and
 *     business invariants. Those are independent controls, not access rules.
 */
import type { NextFunction, Request, RequestHandler, Response } from "express";

import routeAccessManifestJson from "../../../config/route-access-manifest.json";
import { logger } from "../../lib/logger";
import { apiError } from "@shared/i18n/serverMessages";
import { storage } from "../../storage";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { enforcePermissionKey } from "../../lib/permissionMiddleware";
import { isFactoryLabelBannerPath } from "../../services/security/activeCompanyPermissionPolicy";
import type { ActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { ACCESS_POLICIES, type AccessPolicy } from "./accessPolicies";
import { authorizePathCompanyIdsAndActions, establishCompanyScope } from "./companyScopeStage";
import { markOfflinePageRead } from "./offlinePageReadPolicy";
import {
  ACCESS_POLICY_NAMES,
  POLICIES_AFTER_PERMISSIONS,
  POLICIES_BEFORE_MODULE_PERMISSIONS,
  RouteAccessManifestError,
  RouteAccessResolver,
  type AccessPolicyName,
  type EffectiveRouteAccess,
  type RouteAccessManifest,
} from "./routeAccessManifest";

declare global {
  namespace Express {
    interface Request {
      /** The declared access rule this request was authorized against. */
      routeAccess?: EffectiveRouteAccess;
    }
  }
}

export interface ManifestAccessBoundaryOptions {
  /** Defaults to config/route-access-manifest.json. */
  manifest?: RouteAccessManifest;
  /** Defaults to the production policy resolvers. */
  policies?: Readonly<Record<AccessPolicyName, AccessPolicy>>;
}

function isProtectedRequestPath(path: string): boolean {
  // Private banner files are database-backed, not public static assets.
  // Compare without case so a differently-cased URL cannot skip the boundary.
  const lower = path.toLowerCase();
  return lower === "/api" || lower.startsWith("/api/") || isFactoryLabelBannerPath(lower);
}

function logDenial(
  req: Request,
  access: EffectiveRouteAccess | null,
  context: ActiveCompanyPermissionContext | null,
  event: string,
  code: string
): void {
  logger.error(
    JSON.stringify({
      event,
      ts: new Date().toISOString(),
      userId: context?.userId ?? req.session?.userId ?? null,
      role: context?.role ?? req.session?.currentRole ?? null,
      companyId: context?.companyId ?? req.session?.currentCompanyId ?? null,
      method: req.method,
      path: req.path,
      rules: access?.ruleIds ?? null,
      code,
    })
  );
}

/**
 * The route's own requireRole, applied before any policy looks a record up, so
 * a role the route refuses always gets 403 and never learns from a 404 or a
 * 409 whether the record exists. Same rule and answer as requireRole, which
 * still runs in the route's chain.
 */
function enforceSessionRoles(req: Request, res: Response, access: EffectiveRouteAccess): boolean {
  const role = req.session?.currentRole;
  if (!access.sessionRoleAllow || !role) return true;
  if (access.sessionRoleAllow.includes(role) || hasRolePermission(role, "system.developer")) return true;
  logDenial(req, access, null, "route_access_role_denied", "ROLE_FORBIDDEN");
  res.status(403).json(apiError("ROLE_FORBIDDEN"));
  return false;
}

/** The route's own role check, then the policies that must run before module permissions. */
async function runRolesThenEarlyPolicies(
  req: Request,
  res: Response,
  access: EffectiveRouteAccess,
  runPolicies: (
    req: Request,
    res: Response,
    access: EffectiveRouteAccess,
    include: (name: AccessPolicyName) => boolean
  ) => Promise<boolean>
): Promise<boolean> {
  if (!enforceSessionRoles(req, res, access)) return false;
  return runPolicies(req, res, access, (name) => POLICIES_BEFORE_MODULE_PERMISSIONS.has(name));
}

/** Company-role rule declared by the route, checked against the database role. */
async function enforceCompanyRoles(
  req: Request,
  res: Response,
  access: EffectiveRouteAccess,
  context: ActiveCompanyPermissionContext
): Promise<boolean> {
  for (const rule of access.companyRoles) {
    if (rule.allow && !rule.allow.includes(context.role)) {
      if (rule.reason === "global-export-center") {
        logDenial(req, access, context, "operational_permission_denied", "GLOBAL_EXPORT_DEVELOPER_REQUIRED");
        res.status(403).json({
          message: "Admin or Developer access is required for the all-company export center.",
          code: "GLOBAL_EXPORT_DEVELOPER_REQUIRED",
        });
        return false;
      }
      logDenial(req, access, context, "operational_permission_denied", "OPERATIONAL_ROLE_DENIED");
      res.status(403).json({
        message: "Your role is not allowed to perform this operational task.",
        code: "OPERATIONAL_ROLE_DENIED",
      });
      return false;
    }
    // Archives, delivery settings and recipients are global. A company Admin
    // may use them only with explicit unrestricted admin membership in every
    // company included by the existing export service (including inactive ones).
    if (rule.reason === "global-export-center" && hasRolePermission(context.role, "company.admin")) {
      const [companies, memberships] = await Promise.all([
        storage.getAllCompanies(),
        storage.getUserCompaniesWithRoles(context.userId),
      ]);
      const authorized = new Set(
        memberships
          .filter((entry) => hasRolePermission(entry.role, "system.admin") && entry.assignedLocationId == null)
          .map((entry) => entry.companyId)
      );
      const hasGlobalExportAdminScope = () =>
        context.assignedLocationId != null ||
        !companies.length ||
        !companies.every((company) => authorized.has(company.id));
      if (hasGlobalExportAdminScope()) {
        logDenial(req, access, context, "operational_permission_denied", "GLOBAL_EXPORT_ADMIN_SCOPE_REQUIRED");
        res.status(403).json({
          code: "GLOBAL_EXPORT_ADMIN_SCOPE_REQUIRED",
          message:
            "Full backup and delivery settings require Admin access to every company. Company-specific tools remain available.",
        });
        return false;
      }
    }
    if (rule.deny?.includes(context.role)) {
      logDenial(req, access, context, "operational_permission_denied", "OPERATIONAL_ROLE_DENIED");
      res.status(403).json({
        message: "Your role is not allowed to perform this operational task.",
        code: "OPERATIONAL_ROLE_DENIED",
      });
      return false;
    }
  }
  return true;
}

async function enforcePermissions(
  req: Request,
  res: Response,
  access: EffectiveRouteAccess,
  context: ActiveCompanyPermissionContext,
  modules: boolean
): Promise<boolean> {
  for (const permission of access.permissions) {
    if ((permission.type === "module") !== modules) continue;
    if (permission.bypassRoles.includes(context.role)) continue;
    if (!(await enforcePermissionKey(req, res, permission.key, permission.type))) return false;
  }
  return true;
}

/** Company binding applied to a signed-in request whose URL names no route. */
const UNDECLARED_ROUTE_ACCESS: EffectiveRouteAccess = {
  ruleIds: [],
  companyScope: "request-resolved",
  crossCompany: new Set(),
  companyRoles: [],
  sessionRoleAllow: null,
  permissions: [],
  policies: [],
  pathCompanyIds: [],
  methodFallback: false,
};

export function createManifestAccessBoundary(options: ManifestAccessBoundaryOptions = {}): RequestHandler {
  // Compiled once. An invalid manifest throws here, so a server with a broken
  // access declaration never starts serving requests.
  const resolver = new RouteAccessResolver(options.manifest ?? (routeAccessManifestJson as RouteAccessManifest));
  const policies = options.policies ?? ACCESS_POLICIES;
  // Every policy a rule can name must have a resolver before the first request.
  const unresolved = ACCESS_POLICY_NAMES.filter((name) => typeof policies[name] !== "function");
  if (unresolved.length) {
    throw new RouteAccessManifestError(unresolved.map((name) => `policy "${name}" has no resolver`));
  }

  async function runPolicies(
    req: Request,
    res: Response,
    access: EffectiveRouteAccess,
    include: (name: AccessPolicyName) => boolean
  ): Promise<boolean> {
    for (const name of access.policies) {
      if (!include(name)) continue;
      if (!(await policies[name](req, res))) return false;
    }
    return true;
  }

  return function manifestAccessBoundary(req: Request, res: Response, next: NextFunction): void {
    if (!isProtectedRequestPath(req.path)) {
      next();
      return;
    }

    let finished = false;
    const fail = (error: unknown) => {
      if (finished) return;
      finished = true;
      // A resolver that throws must never fall through to the handler.
      // Always hand Express an error object, so a bare rejection cannot be read as "continue".
      next(error instanceof Error ? error : new Error(String(error)));
    };

    const access = resolver.resolve(req.method, req.path);
    if (!access) {
      // No declared route: refuse before any handler or later middleware can
      // answer. Same response as the application's API 404 handler.
      logger.warn(
        JSON.stringify({
          event: "route_access_undeclared",
          ts: new Date().toISOString(),
          userId: req.session?.userId ?? null,
          method: req.method,
          path: req.path,
        })
      );
      const notFound = () => {
        if (finished) return;
        finished = true;
        res.status(404).json({ code: "API_ROUTE_NOT_FOUND", message: "API endpoint not found" });
      };
      if (!req.session?.userId) {
        notFound();
        return;
      }
      // A signed-in request to an unknown URL still passes the company and
      // role checks first, so a role that is refused a whole URL family
      // (settings for ERP Tester, writes for View Only) keeps getting that
      // refusal rather than learning which URLs exist. Then it is 404.
      const callbacks = { proceed: notFound, fail, onCompanyUnavailable: notFound };
      void establishCompanyScope(req, res, UNDECLARED_ROUTE_ACCESS, callbacks).catch(fail);
      return;
    }
    req.routeAccess = access;

    // Signed-out requests carry no company or role to check. The route's own
    // authentication guard answers them (401), or the route is public.
    if (!req.session?.userId) {
      next();
      return;
    }
    if (access.companyScope === "none" || access.companyScope === "context-optional") {
      next();
      return;
    }

    void establishCompanyScope(req, res, access, {
      proceed: async (context) => {
        try {
          if (!(await runRolesThenEarlyPolicies(req, res, access, runPolicies))) return;
          if (!(await enforcePermissions(req, res, access, context, true))) return;
          if (
            !(await runPolicies(
              req,
              res,
              access,
              (name) => !POLICIES_BEFORE_MODULE_PERMISSIONS.has(name) && !POLICIES_AFTER_PERMISSIONS.has(name)
            ))
          ) {
            return;
          }
          if (!(await enforceCompanyRoles(req, res, access, context))) return;
          if (!(await enforcePermissions(req, res, access, context, false))) return;
          if (!(await runPolicies(req, res, access, (name) => POLICIES_AFTER_PERMISSIONS.has(name)))) return;
          if (!(await authorizePathCompanyIdsAndActions(req, res, access, context))) return;
          markOfflinePageRead(req, res, access, context);
          if (finished) return;
          finished = true;
          next();
        } catch (error) {
          fail(error);
        }
      },
      fail,
    }).catch(fail);
  };
}
