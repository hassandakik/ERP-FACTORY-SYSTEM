// Extracted from ./registerRetailStockCountSessionRoutes.ts
import type { Express, Request, Response } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { retailStockCountSessions } from "@shared/schema";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import {
  RetailStockCountConflictError,
  RetailStockCountValidationError,
} from "../../services/retail/retail-stock-count/retailStockCount";
import { requireRetailLocationScope } from "./retailLocationAccess";
import { requireRetailCompany } from "./retailPosContext";

export function respondStockCountError(res: Parameters<Parameters<Express["post"]>[1]>[1], error: unknown): void {
  if (error instanceof RetailStockCountConflictError) {
    res.status(409).json({ message: error.message, code: error.code, details: error.details });
    return;
  }
  if (error instanceof RetailStockCountValidationError) {
    res.status(400).json({ message: error.message });
    return;
  }
  const message = getErrorMessage(error);
  res.status(message.includes("not found") ? 404 : 400).json({ message });
}

// A session's location is fixed at creation. Check its stored identity before any
// detail, scan, review, cancellation, or finalization uses a caller-supplied session ID.
export async function requireStockCountSessionCompany(req: Request, res: Response) {
  const companyId = await requireRetailCompany(req, res);
  if (!companyId) return null;
  const scope = await requireRetailLocationScope(req, res, companyId);
  if (!scope) return null;
  const sessionId = Number(req.params.id);
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0 || sessionId > 2147483647) {
    res.status(400).json({ message: "Invalid session" });
    return null;
  }
  if (scope.locations) {
    const [session] = await db
      .select({ id: retailStockCountSessions.id })
      .from(retailStockCountSessions)
      .where(
        and(
          eq(retailStockCountSessions.companyId, companyId),
          eq(retailStockCountSessions.id, sessionId),
          inArray(retailStockCountSessions.locationId, scope.locations)
        )
      )
      .limit(1);
    if (!session) {
      res.status(404).json({ message: "Stock count session not found" });
      return null;
    }
  }
  return companyId;
}
