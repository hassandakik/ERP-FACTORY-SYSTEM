// Extracted from ./registerSpContainerImportValidateRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { sendBoundedList } from "../../../lib/sqlListPage";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { spContainerLines, spContainers } from "@shared/schema";
import { parseNum, requireSpCompany } from "../spHelpers";
import { sendVoucherCorrectionRefusal } from "../../../services/factory/factoryVoucherCorrection";
import { PostingValidationError } from "../../../services/accounting/centralPostingEngine";

export function registerSpContainerListRoutes(app: Express) {
  app.get("/api/sp/containers", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const scope = eq(spContainers.companyId, companyId);
      // Lines are loaded for the page of containers being sent only.
      return await sendBoundedList(req, res, {
        rows: async (limit, offset) => {
          const containers = await db
            .select()
            .from(spContainers)
            .where(scope)
            .orderBy(desc(spContainers.createdAt), desc(spContainers.id))
            .limit(limit)
            .offset(offset);
          if (containers.length === 0) return [];
          const ids = containers.map((c) => c.id);
          const lines = await db
            .select()
            .from(spContainerLines)
            .where(and(eq(spContainerLines.companyId, companyId), inArray(spContainerLines.containerId, ids)));
          return containers.map((c) => ({
            ...c,
            lines: lines.filter((l) => l.containerId === c.id),
            totalQty: lines.filter((l) => l.containerId === c.id).reduce((s, l) => s + parseNum(l.qty), 0),
          }));
        },
        count: async () => (await db.select({ n: count() }).from(spContainers).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      if (sendVoucherCorrectionRefusal(res, error)) return;
      if (error instanceof PostingValidationError)
        return res.status(400).json({ code: error.code, message: error.message });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
