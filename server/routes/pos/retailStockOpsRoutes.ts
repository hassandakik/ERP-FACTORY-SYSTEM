import type { Express } from "express";
import { and, desc, eq } from "drizzle-orm";
import { locations, retailStockMovements, users } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requireRetailCompany } from "./retailPosContext";
import { registerRetailStockOpsRoutesStep1, toNumber } from "./registerRetailStockOpsRoutesStep1";
import { registerRetailStockOpsRoutesStep2 } from "./registerRetailStockOpsRoutesStep2";
export { retailExchangeSchema } from "./registerRetailStockOpsRoutesStep2";

export function registerRetailStockOpsRoutes(app: Express): void {
  registerRetailStockOpsRoutesStep1(app);

  registerRetailStockOpsRoutesStep2(app);

  /** Full audit trail for one exact variant: every movement with before/after, location, user and reason. */
  app.get("/api/retail/variants/:id/movements", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const variantId = Number(req.params.id);
      if (!Number.isInteger(variantId) || variantId <= 0) return res.status(400).json({ message: "Invalid variant" });
      const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 1000);
      const rows = await db
        .select({
          id: retailStockMovements.id,
          movementType: retailStockMovements.movementType,
          locationId: retailStockMovements.locationId,
          locationName: locations.name,
          quantityDelta: retailStockMovements.quantityDelta,
          quantityBefore: retailStockMovements.quantityBefore,
          quantityAfter: retailStockMovements.quantityAfter,
          referenceType: retailStockMovements.referenceType,
          referenceId: retailStockMovements.referenceId,
          metadata: retailStockMovements.metadata,
          createdAt: retailStockMovements.createdAt,
          createdBy: users.username,
        })
        .from(retailStockMovements)
        .leftJoin(locations, eq(locations.id, retailStockMovements.locationId))
        .leftJoin(users, eq(users.id, retailStockMovements.createdBy))
        .where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.variantId, variantId)))
        .orderBy(desc(retailStockMovements.createdAt), desc(retailStockMovements.id))
        .limit(limit);
      const locationNames = new Map(
        (
          await db
            .select({ id: locations.id, name: locations.name })
            .from(locations)
            .where(eq(locations.companyId, companyId))
        ).map((row) => [row.id, row.name])
      );
      res.json(
        rows.map((row) => {
          const meta = (row.metadata ?? {}) as Record<string, unknown>;
          const counterpartId = Number(meta.toLocationId ?? meta.fromLocationId ?? 0);
          return {
            ...row,
            quantityDelta: toNumber(row.quantityDelta),
            quantityBefore: toNumber(row.quantityBefore),
            quantityAfter: toNumber(row.quantityAfter),
            reason: typeof meta.reason === "string" ? meta.reason : null,
            counterpartLocation: counterpartId ? (locationNames.get(counterpartId) ?? null) : null,
          };
        })
      );
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
