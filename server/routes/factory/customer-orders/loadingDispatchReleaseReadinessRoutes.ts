/** Phase 10: read-only Factory dispatch release gate and TablePlus readiness. */
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";

import { requireAuth } from "../../../auth";
import { getFactoryAccessState, requireFactoryTabAccess } from "../../../lib/factoryAccessControl";
import { parseId } from "../../../lib/parseId";

import { logger } from "../../../lib/logger";

import { sendHttpError } from "../../../lib/httpHandlers";
import { loadReleaseReadiness } from "../../../services/factory/customer-orders/loadReleaseReadiness";

const gate = requireFactoryTabAccess("factory/invoicing", "hide_invoicing_loadings_tab");
export function registerFactoryDispatchReleaseReadinessRoutes(app: Express): void {
  app.get(
    "/api/factory/customer-orders/:id/loading-dispatches/release-readiness",
    requireAuth,
    gate,
    async (req, res) => {
      try {
        const access = await getFactoryAccessState(req);
        if (!access?.hasFactoryAccess || !hasRolePermissionIgnoringCase(access.role, "company.privileged")) {
          return res.status(403).json({
            code: "FACTORY_RELEASE_ACCESS_REQUIRED",
            message: "Only Admin, Owner or Developer can inspect dispatch accounting release safeguards",
          });
        }
        const orderId = parseId(req.params.id);
        if (orderId === null)
          return res.status(400).json({ code: "INVALID_LOADING", message: "Invalid loading order" });
        const out = await loadReleaseReadiness({ orderId, access });
        if (!out)
          return res
            .status(404)
            .json({ code: "LOADING_NOT_FOUND", message: "Loading not found in selected Factory company" });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(out);
      } catch (error) {
        logger.error("Factory dispatch release readiness probe failed", { error });
        return sendHttpError(res, error, {
          code: "RELEASE_READINESS_ERROR",
          message: "Could not verify the Factory dispatch release safeguards",
        });
      }
    }
  );
}
