import type { RequestHandler } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { apiError } from "@shared/i18n/serverMessages";
import { SYSTEM_AVAILABILITY_PATH, SYSTEM_OFFLINE_CODE, SYSTEM_OFFLINE_HEADER } from "@shared/systemAvailability";
import { isFactoryLabelBannerPath } from "../services/security/activeCompanyPermissionPolicy";
import { readGlobalOfflineUntil } from "../services/globalSystemAvailability";

// Session identity and recovery must stay reachable; none of these endpoints
// may post business transactions. A new Developer login must remain possible.
const recoveryReads = new Set([
  SYSTEM_AVAILABILITY_PATH,
  "/api/auth/me",
  "/api/auth/session-company",
  "/api/health",
  "/api/boot",
  "/api/build-info",
  "/api/csrf-token",
]);
const recoveryWrites = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/2fa/enroll/start",
  "/api/auth/2fa/enroll/confirm",
  "/api/auth/2fa/verify",
]);

export function isGlobalOfflineExempt(method: string, path: string): boolean {
  if (method === "OPTIONS") return true;
  if (method === "GET" || method === "HEAD") return recoveryReads.has(path);
  return method === "POST" && recoveryWrites.has(path);
}

export const systemAvailabilityBoundary: RequestHandler = async (req, res, next) => {
  const path = req.path.replace(/\/$/, "");
  if (!(path.startsWith("/api/") || isFactoryLabelBannerPath(path) || path === "/shared-stock/data")) return next();
  if (isGlobalOfflineExempt(req.method, path)) return next();
  if (req.session?.userId && hasRolePermission(req.session.currentRole, "system.developer")) return next();
  const until = await readGlobalOfflineUntil();
  if (until <= Date.now()) return next();
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Retry-After", String(Math.max(1, Math.ceil((until - Date.now()) / 1000))));
  res.setHeader(SYSTEM_OFFLINE_HEADER, "1");
  res.status(503).json(apiError(SYSTEM_OFFLINE_CODE));
};
