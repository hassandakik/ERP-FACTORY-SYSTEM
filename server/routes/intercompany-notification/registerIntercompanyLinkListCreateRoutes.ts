// Extracted from ./triggerIntercompanyNotificationsHelpers.ts
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { intercompanyAccountLinks, intercompanyLinkRecipients, userCompanyRoles, users } from "@shared/schema";
import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { loadIntercompanyLinks } from "../../services/intercompany-notification/loadIntercompanyLinks";

// Ids are stored as given; the configuration-scope middleware already
// requires them to be positive integers (numbers or numeric strings).
const linkId = z.union([z.number(), z.string()]);

export const linkFields = {
  label: z.string().nullable().optional(),
  sourceCompanyId: linkId.optional(),
  sourceLedgerAccountId: linkId.optional(),
  destCompanyId: linkId.optional(),
  destLedgerAccountId: linkId.optional(),
  recipientUserIds: z.array(z.string()).optional(),
};

const createLinkInput = {
  query: emptyQuery,
  body: z.strictObject(linkFields),
} satisfies RequestSchemas;

export function registerIntercompanyLinkListCreateRoutes(app: Express) {
  // ── GET /api/intercompany-links ─────────────────────────────────────────────
  app.get("/api/intercompany-links", requireAuth, requireRole("Admin", "Developer"), async (req, res) => {
    try {
      res.json(await loadIntercompanyLinks());
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  // ── GET /api/intercompany-links/:id/recipients ──────────────────────────────
  app.get(
    "/api/intercompany-links/:id/recipients",
    requireAuth,
    requireRole("Admin", "Developer"),
    async (req, res) => {
      try {
        const linkId = parseInt(req.params.id);
        if (isNaN(linkId)) return res.status(400).json({ message: "Invalid ID" });

        const rows = await db
          .select({
            id: intercompanyLinkRecipients.id,
            userId: intercompanyLinkRecipients.userId,
            username: users.username,
          })
          .from(intercompanyLinkRecipients)
          .leftJoin(users, eq(users.id, intercompanyLinkRecipients.userId))
          .where(eq(intercompanyLinkRecipients.linkId, linkId));

        res.json(rows);
      } catch (err: unknown) {
        sendHttpError(res, err);
      }
    }
  );

  // ── GET /api/companies/:id/member-ids ─────────────────────────────────────
  // Returns IDs of users that have any role in the given company (Admin/Dev only)
  app.get("/api/companies/:id/member-ids", requireAuth, requireRole("Admin", "Developer"), async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      if (isNaN(companyId)) return res.status(400).json({ message: "Invalid company ID" });
      const rows = await db
        .select({ userId: userCompanyRoles.userId })
        .from(userCompanyRoles)
        .where(and(eq(userCompanyRoles.companyId, companyId), ne(userCompanyRoles.role, "Developer")));
      res.json(rows.map((r) => r.userId));
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  // ── POST /api/intercompany-links ────────────────────────────────────────────
  app.post(
    "/api/intercompany-links",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(createLinkInput),
    async (req, res) => {
      try {
        const {
          label,
          sourceCompanyId,
          sourceLedgerAccountId,
          destCompanyId,
          destLedgerAccountId,
          recipientUserIds = [],
        } = req.body;
        if (!sourceCompanyId || !sourceLedgerAccountId || !destCompanyId || !destLedgerAccountId) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        // Validate recipients belong to the destination company
        if (Array.isArray(recipientUserIds) && recipientUserIds.length > 0) {
          const destMembers = await db
            .select({ userId: userCompanyRoles.userId })
            .from(userCompanyRoles)
            .where(
              and(eq(userCompanyRoles.companyId, destCompanyId), inArray(userCompanyRoles.userId, recipientUserIds))
            );
          const validIds = new Set(destMembers.map((r) => r.userId));
          const invalid = (recipientUserIds as string[]).filter((uid) => !validIds.has(uid));
          if (invalid.length > 0) {
            return res
              .status(400)
              .json({ message: "Some selected recipients do not have a role in the destination company" });
          }
        }

        const [link] = await db
          .insert(intercompanyAccountLinks)
          .values({
            label: label || null,
            sourceCompanyId,
            sourceLedgerAccountId,
            destCompanyId,
            destLedgerAccountId,
            active: true,
          })
          .returning();

        if (Array.isArray(recipientUserIds) && recipientUserIds.length > 0) {
          await db
            .insert(intercompanyLinkRecipients)
            .values(recipientUserIds.map((uid: string) => ({ linkId: link.id, userId: uid })));
        }

        res.json(link);
      } catch (err: unknown) {
        sendHttpError(res, err);
      }
    }
  );
}
