import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { SYSTEM_AVAILABILITY_CONTROL_PATH, SYSTEM_AVAILABILITY_PATH } from "@shared/systemAvailability";
import { readGlobalOfflineUntil, setGlobalSystemOffline } from "../../services/globalSystemAvailability";
import { emptyQuery, validateRequest } from "../../lib/validateRequest";
import { logger } from "../../lib/logger";
import { sendHttpError } from "../../lib/httpHandlers";

export function registerSystemAvailabilityRoutes(app: Express): void {
  app.get(SYSTEM_AVAILABILITY_PATH, async (req, res) => {
    const until = await readGlobalOfflineUntil();
    const active = until > Date.now();
    const dev = Boolean(req.session?.userId) && hasRolePermission(req.session.currentRole, "system.developer");
    res.setHeader("Cache-Control", "no-store");
    res.json({
      blocked: Boolean(req.session?.userId) && !dev && active,
      offlineUntil: dev && active ? until : null,
    });
  });
  app.post(
    SYSTEM_AVAILABILITY_CONTROL_PATH,
    requireAuth,
    requireRole("Developer"),
    validateRequest({ query: emptyQuery, body: z.object({ offline: z.boolean() }).strict() }),
    async (req, res) => {
      try {
        const until = await setGlobalSystemOffline(req.body.offline);
        logger.info("[SystemAvailability] Developer changed global accessibility", {
          actorId: req.session.userId,
          offlineUntil: until,
        });
        res.json({ blocked: false, offlineUntil: until || null });
      } catch (error) {
        sendHttpError(res, error);
      }
    }
  );
}
