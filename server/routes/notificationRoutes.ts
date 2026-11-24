import type { Express } from "express";
import { getErrorMessage } from "../lib/httpHandlers";
import { db } from "../db";
import { requireAuth } from "../auth";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../lib/validateRequest";
import { notifications, notificationRules, users, userCompanyRoles, companies, customerOrders } from "@shared/schema";
import { eq, and, desc, sql, inArray, lt } from "drizzle-orm";
import { NOTIFICATION_EVENT_TYPES } from "../lib/notificationService";
import { notificationHistoryQuery } from "../lib/notificationHistoryQuery";
import { registerPushSubscriptionRoutes } from "./notificationPushRoutes";

const ALLOWED_ROLES = ["Developer", "Admin"];

// The handler keeps its role check and its eventType / recipientUserIds checks.
const notificationRulesInput = {
  query: emptyQuery,
  body: z.strictObject({
    eventType: z.string().optional(),
    recipientUserIds: z.array(z.string()).optional(),
  }),
} satisfies RequestSchemas;

// The handler keeps its parseInt / NaN check on the id.
const markNotificationReadInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

const markAllNotificationsReadInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerNotificationRoutes(app: Express) {
  registerPushSubscriptionRoutes(app);
  // GET /api/notifications — current user's notifications for the active company, enriched with triggered-by username
  app.get(
    "/api/notifications",
    requireAuth,
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const userId = req.session?.userId;
        const companyId = req.session?.currentCompanyId;
        if (!userId) return res.status(401).json({ message: "Not authenticated" });
        if (!companyId) return res.status(400).json({ message: "Select a company first" });

        const parsed = notificationHistoryQuery.safeParse(req.query);
        if (!parsed.success) return res.status(400).json({ message: "Invalid notification query" });
        const { unread, type: typeFilter, limit = 60, beforeId, history } = parsed.data;
        const unreadOnly = unread === "true";
        if (beforeId !== undefined && history !== "true") {
          return res.status(400).json({ message: "History cursor requires history mode" });
        }

        const conditions = [eq(notifications.recipientUserId, userId)];
        // Scope to the currently-selected company
        conditions.push(eq(notifications.companyId, companyId));
        if (unreadOnly) conditions.push(eq(notifications.isRead, false));
        if (beforeId !== undefined) conditions.push(lt(notifications.id, beforeId));
        if (typeFilter && typeFilter !== "all") {
          if (typeFilter === "loading") {
            conditions.push(sql`${notifications.eventType} IN ('LOADING_STARTED','LOADING_FINALIZED')`);
          } else if (typeFilter === "invoice") {
            conditions.push(sql`${notifications.eventType} IN ('INVOICE_PENDING','INVOICE_FINALIZED')`);
          } else if (typeFilter === "factory") {
            conditions.push(
              inArray(
                notifications.eventType,
                Object.values(NOTIFICATION_EVENT_TYPES).filter((event) => event.startsWith("FACTORY_"))
              )
            );
          } else if (typeFilter === "erp") {
            conditions.push(
              inArray(
                notifications.eventType,
                Object.values(NOTIFICATION_EVENT_TYPES).filter((event) => event.startsWith("ERP_"))
              )
            );
          } else if (typeFilter === "intercompany") {
            conditions.push(eq(notifications.eventType, "INTERCOMPANY_REQUEST"));
          }
        }

        const rows = await db
          .select()
          .from(notifications)
          .where(and(...conditions))
          .orderBy(history === "true" ? desc(notifications.id) : desc(notifications.createdAt), desc(notifications.id))
          .limit(limit);

        // Enrich with triggeredBy username
        const triggerUserIds = [...new Set(rows.map((r) => r.triggeredByUserId).filter(Boolean))] as string[];
        const triggerUsers =
          triggerUserIds.length > 0
            ? await db
                .select({ id: users.id, username: users.username })
                .from(users)
                .where(inArray(users.id, triggerUserIds))
            : [];
        const userMap = Object.fromEntries(triggerUsers.map((u) => [u.id, u.username]));

        // Enrich with company name
        const companyIds = [...new Set(rows.map((r) => r.companyId).filter((id): id is number => id !== null))];
        const companyRows =
          companyIds.length > 0
            ? await db
                .select({ id: companies.id, name: companies.name })
                .from(companies)
                .where(inArray(companies.id, companyIds))
            : [];
        const companyMap = Object.fromEntries(companyRows.map((c) => [c.id, c.name]));

        // Load destinations once for the relevant order-backed notifications.
        // Resolve at read time so loading-started notifications also show a
        // destination entered later, without changing stored notification history.
        const orderEventTypes = new Set(["LOADING_STARTED", "LOADING_FINALIZED", "INVOICE_FINALIZED"]);
        const linkedOrderNotifications = rows.filter(
          (n) =>
            orderEventTypes.has(n.eventType) &&
            n.entityType === "customer_order" &&
            n.entityId != null &&
            n.companyId != null
        );
        const linkedOrderIds = [...new Set(linkedOrderNotifications.map((n) => n.entityId!))];
        const linkedCompanyIds = [...new Set(linkedOrderNotifications.map((n) => n.companyId!))];
        const destinationRows =
          linkedOrderIds.length > 0
            ? await db
                .select({
                  id: customerOrders.id,
                  companyId: customerOrders.companyId,
                  destination: customerOrders.destination,
                })
                .from(customerOrders)
                .where(
                  and(inArray(customerOrders.id, linkedOrderIds), inArray(customerOrders.companyId, linkedCompanyIds))
                )
            : [];
        const destinationByOrder = new Map(
          destinationRows.map((order) => [`${order.companyId}:${order.id}`, order.destination?.trim() || ""])
        );

        const enriched = rows.map((n) => {
          const destination =
            orderEventTypes.has(n.eventType) &&
            n.entityType === "customer_order" &&
            n.entityId != null &&
            n.companyId != null
              ? destinationByOrder.get(`${n.companyId}:${n.entityId}`)
              : undefined;
          return {
            ...n,
            message: destination ? `${n.message} — Destination: ${destination}` : n.message,
            triggeredByUsername: n.triggeredByUserId ? (userMap[n.triggeredByUserId] ?? null) : null,
            companyName: n.companyId ? (companyMap[n.companyId] ?? null) : null,
          };
        });

        res.json(enriched);
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // GET /api/notifications/unread-count
  app.get(
    "/api/notifications/unread-count",
    requireAuth,
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const userId = req.session?.userId;
        const companyId = req.session?.currentCompanyId;
        if (!userId || !companyId) return res.json({ count: 0 });
        const conds = [eq(notifications.recipientUserId, userId), eq(notifications.isRead, false)];
        conds.push(eq(notifications.companyId, companyId));
        const [row] = await db
          .select({ count: sql<number>`COUNT(*)::int` })
          .from(notifications)
          .where(and(...conds));
        res.json({ count: row?.count ?? 0 });
      } catch {
        res.json({ count: 0 });
      }
    }
  );

  // POST /api/notifications/:id/read
  app.post(
    "/api/notifications/:id/read",
    requireAuth,
    validateRequest(markNotificationReadInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const userId = req.session?.userId;
        const id = parseInt(validatedInput(req, markNotificationReadInput).params.id);
        const companyId = req.session?.currentCompanyId;
        if (!userId || !companyId || isNaN(id)) return res.status(400).json({ message: "Invalid request" });
        await db
          .update(notifications)
          .set({ isRead: true, readAt: new Date() })
          .where(
            and(
              eq(notifications.id, id),
              eq(notifications.recipientUserId, userId),
              eq(notifications.companyId, companyId)
            )
          );
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // POST /api/notifications/read-all
  app.post(
    "/api/notifications/read-all",
    requireAuth,
    validateRequest(markAllNotificationsReadInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const userId = req.session?.userId;
        const companyId = req.session?.currentCompanyId;
        if (!userId) return res.status(401).json({ message: "Not authenticated" });
        if (!companyId) return res.status(400).json({ message: "Select a company first" });
        const conds = [eq(notifications.recipientUserId, userId), eq(notifications.isRead, false)];
        if (companyId) conds.push(eq(notifications.companyId, companyId));
        await db
          .update(notifications)
          .set({ isRead: true, readAt: new Date() })
          .where(and(...conds));
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // GET /api/notification-rules — admin/dev only
  app.get(
    "/api/notification-rules",
    requireAuth,
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const role = req.session?.currentRole;
        if (!ALLOWED_ROLES.includes(role ?? "")) {
          return res.status(403).json({ message: "Forbidden" });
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

  // PUT /api/notification-rules — admin/dev only; replaces all rules for given eventType
  app.put(
    "/api/notification-rules",
    requireAuth,
    validateRequest(notificationRulesInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const role = req.session?.currentRole;
        if (!ALLOWED_ROLES.includes(role ?? "")) {
          return res.status(403).json({ message: "Forbidden" });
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

  // GET /api/notification-users — users list for recipient picker (admin/dev only)
  app.get(
    "/api/notification-users",
    requireAuth,
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const role = req.session?.currentRole;
        if (!ALLOWED_ROLES.includes(role ?? "")) {
          return res.status(403).json({ message: "Forbidden" });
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
