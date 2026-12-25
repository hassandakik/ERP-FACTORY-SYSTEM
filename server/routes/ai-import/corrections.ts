/**
 * aiImportRoutes: AiImportCorrection endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { SQL } from "drizzle-orm";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { deleteCorrectionInput } from "./aiImportSchemas";
import { aiCorrectionMemory } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { sendBoundedList } from "../../lib/sqlListPage";

function correctionList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select()
        .from(aiCorrectionMemory)
        .where(scope)
        .orderBy(aiCorrectionMemory.memoryType, aiCorrectionMemory.rawValue, aiCorrectionMemory.id)
        .limit(limit)
        .offset(offset),
    count: () => db.$count(aiCorrectionMemory, scope),
  };
}

export function registerAiImportCorrectionRoutes(app: Express) {
  // GET /api/ai-import/corrections
  // List all correction memory entries for the current company.
  // Optional query param: ?memoryType=item_alias
  app.get("/api/ai-import/corrections", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const memoryTypeFilter = req.query.memoryType as string | undefined;

      const scope = memoryTypeFilter
        ? and(eq(aiCorrectionMemory.companyId, companyId), eq(aiCorrectionMemory.memoryType, memoryTypeFilter))
        : eq(aiCorrectionMemory.companyId, companyId);
      await sendBoundedList(req, res, correctionList(scope));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  // DELETE /api/ai-import/corrections/:id
  // Remove a specific correction so the validator falls back to fuzzy matching.
  app.delete(
    "/api/ai-import/corrections/:id",
    requireAuth,
    validateRequest(deleteCorrectionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const corrId = parseInt(req.params.id);
        if (isNaN(corrId)) return res.status(400).json({ message: "Invalid id" });

        const [existing] = await db
          .select({ id: aiCorrectionMemory.id, companyId: aiCorrectionMemory.companyId })
          .from(aiCorrectionMemory)
          .where(eq(aiCorrectionMemory.id, corrId));

        if (!existing) return res.status(404).json({ message: "Correction not found" });
        if (existing.companyId !== companyId) return res.status(403).json(apiError("ROLE_FORBIDDEN"));

        await db.delete(aiCorrectionMemory).where(eq(aiCorrectionMemory.id, corrId));
        res.json({ success: true });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
