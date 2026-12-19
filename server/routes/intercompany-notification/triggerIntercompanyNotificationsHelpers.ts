// Extracted from ./triggerIntercompanyNotifications.ts
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import {
  intercompanyAccountLinks,
  intercompanyLinkRecipients,
  intercompanyPaymentRequests,
  userCompanyRoles,
  vouchers,
} from "@shared/schema";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { registerIntercompanyLinkListCreateRoutes, linkFields } from "./registerIntercompanyLinkListCreateRoutes";

const linkParams = z.strictObject({ id: stringParam });

const updateLinkInput = {
  params: linkParams,
  query: emptyQuery,
  body: z.strictObject({ ...linkFields, active: z.boolean().optional() }),
} satisfies RequestSchemas;

const deleteLinkInput = {
  params: linkParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerIntercompanyLinkRoutes(app: Express) {
  registerIntercompanyLinkListCreateRoutes(app);

  // ── PUT /api/intercompany-links/:id ─────────────────────────────────────────
  app.put(
    "/api/intercompany-links/:id",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(updateLinkInput),
    async (req, res) => {
      try {
        const linkId = parseInt(req.params.id);
        if (isNaN(linkId)) return res.status(400).json({ message: "Invalid ID" });

        const {
          label,
          sourceCompanyId,
          sourceLedgerAccountId,
          destCompanyId,
          destLedgerAccountId,
          active,
          recipientUserIds,
        } = req.body;
        const resolveLinkFields = () => ({
          ...(label !== undefined ? { label } : {}),
          ...(sourceCompanyId !== undefined ? { sourceCompanyId } : {}),
          ...(sourceLedgerAccountId !== undefined ? { sourceLedgerAccountId } : {}),
          ...(destCompanyId !== undefined ? { destCompanyId } : {}),
          ...(destLedgerAccountId !== undefined ? { destLedgerAccountId } : {}),
          ...(active !== undefined ? { active } : {}),
        });
        const linkFields = resolveLinkFields();

        let updated: typeof intercompanyAccountLinks.$inferSelect | undefined;
        if (Object.keys(linkFields).length > 0) {
          const [row] = await db
            .update(intercompanyAccountLinks)
            .set(linkFields)
            .where(eq(intercompanyAccountLinks.id, linkId))
            .returning();
          updated = row;
          if (!updated) return res.status(404).json({ message: "Link not found" });
        } else {
          // Only recipients are being updated — fetch the link for validation below
          const [row] = await db
            .select()
            .from(intercompanyAccountLinks)
            .where(eq(intercompanyAccountLinks.id, linkId))
            .limit(1);
          updated = row;
          if (!updated) return res.status(404).json({ message: "Link not found" });
        }
        if (Array.isArray(recipientUserIds)) {
          // Validate recipients belong to the destination company
          const resolveEffectiveDestCompanyId = () => destCompanyId ?? updated.destCompanyId;
          const effectiveDestCompanyId = resolveEffectiveDestCompanyId();
          if (recipientUserIds.length > 0) {
            const destMembers = await db
              .select({ userId: userCompanyRoles.userId })
              .from(userCompanyRoles)
              .where(
                and(
                  eq(userCompanyRoles.companyId, effectiveDestCompanyId),
                  inArray(userCompanyRoles.userId, recipientUserIds)
                )
              );
            const validIds = new Set(destMembers.map((r) => r.userId));
            const invalid = (recipientUserIds as string[]).filter((uid) => !validIds.has(uid));
            if (invalid.length > 0) {
              return res
                .status(400)
                .json({ message: "Some selected recipients do not have a role in the destination company" });
            }
          }
          await db.delete(intercompanyLinkRecipients).where(eq(intercompanyLinkRecipients.linkId, linkId));
          if (recipientUserIds.length > 0) {
            await db
              .insert(intercompanyLinkRecipients)
              .values(recipientUserIds.map((uid: string) => ({ linkId, userId: uid })));
          }
        }

        res.json(updated);
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // ── DELETE /api/intercompany-links/:id ──────────────────────────────────────
  app.delete(
    "/api/intercompany-links/:id",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(deleteLinkInput),
    async (req, res) => {
      try {
        const linkId = parseInt(req.params.id);
        if (isNaN(linkId)) return res.status(400).json({ message: "Invalid ID" });
        await db.delete(intercompanyAccountLinks).where(eq(intercompanyAccountLinks.id, linkId));
        res.json({ success: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // ── GET /api/intercompany-requests/pending-count ────────────────────────────
  // Returns number of pending requests addressed to the logged-in user
  app.get("/api/intercompany-requests/pending-count", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.json({ count: 0 });

      // Find link IDs this user is a recipient of
      const recipientLinks = await db
        .select({ linkId: intercompanyLinkRecipients.linkId })
        .from(intercompanyLinkRecipients)
        .where(eq(intercompanyLinkRecipients.userId, userId));

      if (recipientLinks.length === 0) return res.json({ count: 0 });

      const linkIds = recipientLinks.map((r) => r.linkId);
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(intercompanyPaymentRequests)
        .innerJoin(vouchers, eq(vouchers.id, intercompanyPaymentRequests.fromVoucherId))
        .where(
          and(
            eq(intercompanyPaymentRequests.status, "pending"),
            inArray(intercompanyPaymentRequests.linkId, linkIds),
            isNull(vouchers.deletedAt)
          )
        );

      res.set("Cache-Control", "private, max-age=30");
      res.json({ count: row?.count ?? 0 });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });
}
