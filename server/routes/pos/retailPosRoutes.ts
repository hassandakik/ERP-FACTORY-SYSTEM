import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { retailMovementMetadata } from "./retailMovementMetadata";
import { writeOrdinarySackStockTx } from "../../services/retail/ordinarySackStockTx";
import { lockSackPosCompanyTx } from "../../services/retail/retailSackPosStockTx";
import type { Express, Request, Response } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import { retailStockMovements, retailStockOperations } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { HttpError, getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { retailLocationRefusal, requireRetailLocationScope } from "./retailLocationAccess";
import { currentUserId, ensureCompanyLocation, requireRetailCompany, toNumber } from "./retailPosContext";
import { addMovement, lockInventoryRow, setInventoryQuantity } from "../../services/retail/retailStockLedger";
import { trackRetailStockValueTx } from "../../services/retail/retailInventoryJournal";
import { ensureRetailVariant } from "../../services/retail/retail-sale/retailSaleService";
import { createRetailTransferDocumentTx } from "../../services/retail/retail-transfer-documents/retailTransferDocuments";
import { registerRetailPosCancellationRoute } from "./retailPosCancellationRoutes";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { adjustmentInput, registerRetailCartRoutes, transferInput } from "./registerRetailCartRoutes";
import { registerRetailSaleReturnRoutes } from "./registerRetailSaleReturnRoutes";

export function registerRetailPosRoutes(app: Express): void {
  registerRetailCartRoutes(app);
  registerRetailSaleReturnRoutes(app);
  registerRetailSaleCreateRoutes(app);
}

function registerRetailSaleCreateRoutes(app: Express) {
  app.post("/api/pos/retail/transfers", requireAuth, validateRequest(transferInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const body = validatedInput(req, transferInput).body;
      if (hasRolePermission(req.user?.role, "pos.terminal"))
        return res.status(403).json({ message: "POS users cannot transfer retail stock" });
      if (body.fromLocationId === body.toLocationId)
        return res.status(400).json({ message: "Transfer locations must be different" });
      // An immediate transfer both ships and receives, so both stores must be the user's.
      const locationRefusal = await retailLocationRefusal(req, companyId, [body.fromLocationId, body.toLocationId]);
      if (locationRefusal)
        return res.status(403).json({ code: "RETAIL_LOCATION_NOT_ASSIGNED", message: locationRefusal });
      await Promise.all([
        ensureCompanyLocation(companyId, body.fromLocationId),
        ensureCompanyLocation(companyId, body.toLocationId),
      ]);
      const items = "items" in body ? body.items : [{ variantId: body.variantId, quantity: body.quantity }];
      const result = await db.transaction((tx) =>
        createRetailTransferDocumentTx(
          tx,
          companyId,
          { ...body, items },
          { userId: currentUserId(req), username: req.user?.username ?? null },
          Boolean(req.user?.canSellNegativeStock)
        )
      );
      res.status(result.replayed ? 200 : 201).json(result);
    } catch (error) {
      const message = getErrorMessage(error);
      res.status(errorStatus(error, 400)).json({ message });
    }
  });

  app.post("/api/pos/retail/adjustments", requireAuth, validateRequest(adjustmentInput), adjustRetailStock);

  registerRetailPosCancellationRoute(app);

  app.get("/api/pos/retail/movements", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
      const requested = Number(req.query.locationId);
      const locationId = Number.isInteger(requested) && requested > 0 ? requested : undefined;
      const scope = await requireRetailLocationScope(req, res, companyId, locationId);
      if (!scope) return;
      await sendMovementHistory(companyId, locationId, scope.locations, limit, res);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}

async function sendMovementHistory(
  companyId: number,
  locationId: number | undefined,
  allowedLocations: number[] | null,
  limit: number,
  res: Response
) {
  const rows = await db
    .select()
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        locationId ? eq(retailStockMovements.locationId, locationId) : undefined,
        allowedLocations ? inArray(retailStockMovements.locationId, allowedLocations) : undefined
      )
    )
    .orderBy(desc(retailStockMovements.createdAt))
    .limit(limit);
  res.json(
    rows.map((row) => ({
      ...row,
      metadata: retailMovementMetadata(row.metadata),
      quantityDelta: toNumber(row.quantityDelta),
      quantityBefore: toNumber(row.quantityBefore),
      quantityAfter: toNumber(row.quantityAfter),
    }))
  );
}

async function adjustRetailStock(req: Request, res: Response) {
  try {
    const companyId = await requireRetailCompany(req, res);
    if (!companyId) return;
    if (hasRolePermission(req.user?.role, "pos.terminal"))
      return res.status(403).json({ message: "POS users cannot make stock adjustments" });
    const body = validatedInput(req, adjustmentInput).body;
    if (!(await requireRetailLocationScope(req, res, companyId, body.locationId))) return;
    await Promise.all([
      ensureCompanyLocation(companyId, body.locationId),
      ensureRetailVariant(db, companyId, body.variantId),
    ]);
    const userId = currentUserId(req);
    const result = await db.transaction(async (tx) => {
      await lockSackPosCompanyTx(tx, companyId);
      const [operation] = await tx
        .insert(retailStockOperations)
        .values({
          companyId,
          operationType: "adjustment",
          idempotencyKey: body.idempotencyKey,
          createdBy: userId,
          metadata: { reason: body.reason },
        })
        .onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] })
        .returning({ id: retailStockOperations.id });
      if (!operation) return { replayed: true };
      const stock = await lockInventoryRow(tx, companyId, body.variantId, body.locationId);
      const stockValue = await trackRetailStockValueTx(tx, companyId, [
        { variantId: body.variantId, locationId: body.locationId },
      ]);
      const after = stock.quantity + body.quantityDelta;
      if (after < -0.000001 && !req.user?.canSellNegativeStock) {
        throw new HttpError(
          409,
          `Insufficient stock for adjustment. Available: ${stock.quantity}, change: ${body.quantityDelta}`
        );
      }
      const tracked = await writeOrdinarySackStockTx(tx, {
        companyId,
        kind: "adjust",
        target: after,
        variantId: body.variantId,
        locationId: body.locationId,
        actor: { userId, username: req.user?.username },
        eventKey: "adjustment-stock:" + operation.id,
        tracker: stockValue,
      });
      if (!tracked) await setInventoryQuantity(tx, companyId, body.variantId, body.locationId, after);
      await addMovement(tx, {
        companyId,
        variantId: body.variantId,
        locationId: body.locationId,
        movementType: "adjustment",
        quantityDelta: body.quantityDelta,
        before: stock.quantity,
        after,
        eventKey: `adjustment:${operation.id}`,
        referenceType: "retail_adjustment",
        referenceId: operation.id,
        createdBy: userId,
        metadata: {
          ...(tracked ? { sackStock: tracked.allocation } : {}),
          reason: body.reason,
          reference: body.reference ?? null,
        },
      });
      // Wave 17 (D): Dr/Cr Retail inventory against RETAIL-INVENTORY-ADJUSTMENT at the row's cost.
      await stockValue.post({
        kind: "adjustment",
        sourceId: operation.id,
        description: `Retail stock adjustment #${operation.id} · ${body.reason}`,
        actor: { userId, username: req.user?.username ?? null },
      });
      return { replayed: false, operationId: operation.id, quantity: after };
    });
    res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    const message = getErrorMessage(error);
    res.status(message.includes("Insufficient stock") ? 409 : 400).json({ message });
  }
}
