// Extracted from ./baleRelabelRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryBales } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

/** One uploaded row; the handlers read only currentRef (String(...) of it). */
export const relabelRows = z
  .array(z.strictObject({ currentRef: z.union([z.string(), z.number()]).nullable().optional() }))
  .optional();

const validateRelabelInput = {
  query: emptyQuery,
  body: z.strictObject({ rows: relabelRows }),
} satisfies RequestSchemas;

export function registerBaleRelabelValidateRoute(app: Express) {
  /** POST /api/factory/bales/relabel/validate
   *  Dry-run: checks each currentRef against factory_bales. Returns per-row results.
   */
  app.post(
    "/api/factory/bales/relabel/validate",
    requireAuth,
    validateRequest(validateRelabelInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { rows } = req.body;
        if (!Array.isArray(rows) || rows.length === 0) {
          return res.status(400).json({ message: "rows array is required" });
        }

        const refCodes: string[] = rows.map((r) => String(r.currentRef || "").trim()).filter(Boolean);
        if (refCodes.length === 0) return res.status(400).json({ message: "No reference codes provided" });

        // fetch all bales in one query
        const baleRows = await db
          .select({
            referenceNumber: factoryBales.referenceNumber,
            productName: factoryBales.productName,
            articleCode: factoryBales.articleCode,
            weightKg: factoryBales.weightKg,
            status: factoryBales.status,
          })
          .from(factoryBales)
          .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.referenceNumber, refCodes)));

        const baleMap = new Map(baleRows.map((b) => [b.referenceNumber, b]));

        // detect duplicate refs in the uploaded file
        const seen = new Set<string>();
        const dupes = new Set<string>();
        for (const ref of refCodes) {
          if (seen.has(ref)) dupes.add(ref);
          seen.add(ref);
        }

        const results = rows.map((r) => {
          const ref = String(r.currentRef || "").trim();
          if (!ref) return { currentRef: ref, valid: false, error: "Empty reference code" };
          if (dupes.has(ref)) return { currentRef: ref, valid: false, error: "Duplicate in upload" };
          const bale = baleMap.get(ref);
          if (!bale) return { currentRef: ref, valid: false, error: "Not found in inventory" };
          return {
            currentRef: ref,
            valid: true,
            productName: bale.productName || bale.articleCode || "Unknown",
            articleCode: bale.articleCode || "",
            weightKg: bale.weightKg || "0",
            status: bale.status,
          };
        });

        const validCount = results.filter((r) => r.valid).length;
        const invalidCount = results.length - validCount;
        res.json({ results, validCount, invalidCount });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
