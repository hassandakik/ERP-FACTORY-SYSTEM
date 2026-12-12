// Extracted from ./notificationRoutes.ts
import type { Express } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { notificationRules, userCompanyRoles, users } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { NOTIFICATION_EVENT_TYPES } from "../../lib/notificationService";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { apiError } from "@shared/i18n/serverMessages";

const ALLOWED_ROLES = ["Developer", "Admin"];

// The handler keeps its role check and its eventType / recipientUserIds checks.
const notificationRulesInput = {
  query: emptyQuery,
  body: z.strictObject({
    eventType: z.string().optional(),
    recipientUserIds: z.array(z.string()).optional(),
  }),
} satisfies RequestSchemas;

function registerListNotificationRules(app: Express) {
  // GET /api/notification-rules — admin/dev only
  app.get(
    "/api/notification-rules",
    requireAuth,
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const role = req.session?.currentRole;
        if (!ALLOWED_ROLES.includes(role ?? "")) {
          return res.status(403).json(apiError("ROLE_FORBIDDEN"));
        }
        const companyId = req.session?.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "Select a company first" });
        const rules = await db
          .select()
          .from(notificationRules)
          .where(eq(notificationRules.companyId, companyId))
          .orderBy(notificationRules.eventType);
        res.json(rules);
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}

function registerReplaceNotificationRules(app: Express) {
  // PUT /api/notification-rules — admin/dev only; replaces all rules for given eventType
  app.put(
    "/api/notification-rules",
    requireAuth,
    validateRequest(notificationRulesInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const role = req.session?.currentRole;
        if (!ALLOWED_ROLES.includes(role ?? "")) {
          return res.status(403).json(apiError("ROLE_FORBIDDEN"));
        }
        const { eventType, recipientUserIds } = req.body;
        if (!eventType || !Array.isArray(recipientUserIds)) {
          return res.status(400).json({ message: "eventType and recipientUserIds[] are required" });
        }
        if (!Object.values(NOTIFICATION_EVENT_TYPES).includes(eventType)) {
          return res.status(400).json({ message: "Invalid eventType" });
        }

        const companyId = req.session?.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "Select a company first" });
        const uniqueRecipients = [...new Set(recipientUserIds)];
        if (uniqueRecipients.length > 200) return res.status(400).json({ message: "Too many recipients" });
        if (uniqueRecipients.some((id) => typeof id !== "string" || !id.trim())) {
          return res.status(400).json({ message: "Invalid recipient" });
        }
        // Never use a global user list for a company-specific event.
        const eligible =
          uniqueRecipients.length === 0
            ? []
            : await db
                .select({ userId: userCompanyRoles.userId })
                .from(userCompanyRoles)
                .innerJoin(users, eq(users.id, userCompanyRoles.userId))
                .where(
                  and(
                    eq(userCompanyRoles.companyId, companyId),
                    eq(users.active, true),
                    inArray(userCompanyRoles.userId, uniqueRecipients)
                  )
                );
        const valid = new Set(eligible.map((r) => r.userId));
        if (uniqueRecipients.some((id) => !valid.has(id))) {
          return res.status(400).json({ message: "Recipient is not an active member of this company" });
        }
        // Replace is a single atomic operation; a failed insert leaves previous
        // rules unchanged. Same-company concurrent replacements are serialized.
        const updated = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${companyId + ":" + eventType}, 0))`);
          await tx
            .delete(notificationRules)
            .where(and(eq(notificationRules.companyId, companyId), eq(notificationRules.eventType, eventType)));
          if (uniqueRecipients.length > 0) {
            await tx.insert(notificationRules).values(
              uniqueRecipients.map((recipientUserId) => ({
                companyId,
                eventType,
                recipientUserId,
                isEnabled: true,
              }))
            );
          }
          return tx
            .select()
            .from(notificationRules)
            .where(and(eq(notificationRules.companyId, companyId), eq(notificationRules.eventType, eventType)));
        });
        res.json(updated);
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}

function registerNotificationRecipientPicker(app: Express) {
  // GET /api/notification-users — users list for recipient picker (admin/dev only)
  app.get(
    "/api/notification-users",
    requireAuth,
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const role = req.session?.currentRole;
        if (!ALLOWED_ROLES.includes(role ?? "")) {
          return res.status(403).json(apiError("ROLE_FORBIDDEN"));
        }
        const companyId = req.session?.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "Select a company first" });
        const allUsers = await db
          .selectDistinct({ id: users.id, username: users.username })
          .from(users)
          .innerJoin(userCompanyRoles, eq(users.id, userCompanyRoles.userId))
          .where(
            and(
              eq(users.active, true),
              eq(userCompanyRoles.companyId, companyId),
              sql`${users.id} NOT IN (SELECT DISTINCT user_id FROM user_company_roles WHERE role = 'Developer')`
            )
          )
          .orderBy(users.username);
        res.json(allUsers);
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}

export function registerNotificationRuleRoutes(app: Express) {
  registerListNotificationRules(app);
  registerReplaceNotificationRules(app);
  registerNotificationRecipientPicker(app);
}
