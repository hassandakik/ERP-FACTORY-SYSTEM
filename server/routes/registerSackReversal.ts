import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { requireAuth, requireNonPOS } from "../auth";
import { getActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";
import { validateRequest } from "../lib/validateRequest";

import {
  reverseExternalPendingSack,
  sackReversalEnabled,
} from "../services/retail/reverse-external-pending-sack/reverseExternalPendingSack";

import { restoreExternalSackReceipt } from "../services/retail/reverse-external-pending-sack/restoreExternalSackReceipt";
import { reverseSackInput } from "./retailSackIntakeRouteSchemas";
import { sackRoute } from "./registerSackDraftRoutes";
export function registerSackReversal(app: Express) {
  app.post(
    "/api/retail/sack-intake/:id/reverse",
    requireAuth,
    requireNonPOS,
    validateRequest(reverseSackInput),
    sackRoute(async (req, res, companyId) => {
      if (!sackReversalEnabled())
        return res
          .status(409)
          .json({ message: "Sack reversal is disabled pending accounting integration verification" });
      const context = await getActiveCompanyPermissionContext(req);
      if (!hasRolePermission(context.role, "company.owner_or_developer"))
        return res.status(403).json({ message: "Owner approval is required for financial sack reversal" });
      const operation = req.body.action === "restore" ? restoreExternalSackReceipt : reverseExternalPendingSack;
      const result = await operation(companyId, Number(req.params.id), req.body, {
        userId: context.userId,
        username: req.user?.username,
      });
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
}
