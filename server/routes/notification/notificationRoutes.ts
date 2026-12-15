import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../lib/validateRequest";
import { notifications, users, companies, customerOrders } from "@shared/schema";
import { eq, and, desc, sql, inArray, lt } from "drizzle-orm";
import { NOTIFICATION_EVENT_TYPES } from "../../lib/notificationService";
import { notificationHistoryQuery } from "../../lib/notificationHistoryQuery";
import { registerNotificationRuleRoutes } from "./notificationRuleRoutes";
import { registerPushSubscriptionRoutes } from "./notificationPushRoutes";
import { apiError } from "@shared/i18n/serverMessages";

// The handler keeps its parseInt / NaN check on the id.
const markNotificationReadInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

const markAllNotificationsReadInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/** Distinct values in first-seen order, without null or undefined. */
function distinctPresent<T>(values: Array<T | null | undefined>): T[] {
  return [...new Set(values.flatMap((value) => (value == null ? [] : [value])))];
}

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
        if (!userId) return res.status(401).json(apiError("NOT_AUTHENTICATED"));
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
        const linkedOrderIds = distinctPresent(linkedOrderNotifications.map((n) => n.entityId));
        const linkedCompanyIds = distinctPresent(linkedOrderNotifications.map((n) => n.companyId));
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
        if (!userId) return res.status(401).json(apiError("NOT_AUTHENTICATED"));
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

  registerNotificationRuleRoutes(app);
}
