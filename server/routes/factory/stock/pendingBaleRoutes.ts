import type { Express, Request, Response } from "express";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { factoryPendingBales, type FactoryPendingBale } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { requireAuth } from "../../../auth";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { factoryOperationalLocationRefusal } from "../../../services/factory/operationalLocationPolicy";
import { isFactorySessionLocation } from "../../../services/helpers/companyOwnership";
import { validateRequest } from "../../../lib/validateRequest";
import { pendingStockEntryInput } from "./stockEntryRoutesSchemas";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { sendHttpError, getErrorMessage } from "../../../lib/httpHandlers";
import { parseStockEntryRequest } from "./parseStockEntryRequest";
import { finalizeStockEntryTx } from "./finalizeStockEntryTx";
import { pendingRow } from "./pendingBaleStore";
import { savePendingStockEntry } from "./savePendingStockEntry";
import { invalidateFactoryKpis } from "../bales/_helpers";
import { lockCompany } from "../../../lib/companyLocks";

export function registerPendingBaleRoutes(app: Express) {
  app.get("/api/factory/stock-entry/pending", requireAuth, async (req, res) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const rows = await db
        .select()
        .from(factoryPendingBales)
        .where(and(eq(factoryPendingBales.companyId, companyId), isNull(factoryPendingBales.finalizedAt)))
        .orderBy(factoryPendingBales.id);
      const allowed = await Promise.all(
        [...new Set(rows.map((row) => row.erpLocationId))].map(async (id) =>
          (await factoryOperationalLocationRefusal(req, id)) ? null : id
        )
      );
      res.json(rows.filter((row) => allowed.includes(row.erpLocationId)).map(pendingRow));
    } catch (error) {
      sendHttpError(res, error);
    }
  });
  app.post(
    "/api/factory/stock-entry/pending",
    requireAuth,
    validateRequest(pendingStockEntryInput),
    async (req, res) => {
      try {
        return await handlePendingStockEntry(req, res);
      } catch (error) {
        if (sendFactoryCostBasisRefusal(res, error)) return;
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

async function handlePendingStockEntry(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return sendNoCompanySelected(res);
  const date = await companyBusinessDate(companyId);
  if (req.body.pendingIds) {
    if (req.body.pending) return res.status(400).json({ message: "Choose one pending bale action" });
    const result = await finalizePendingBales(req, companyId, date, req.body.pendingIds);
    invalidateFactoryKpis(companyId);
    return res.json(result);
  }
  if (!req.body.pending) return res.status(400).json({ message: "Choose a pending bale action" });
  const entry = await parseStockEntryRequest(req, res);
  if (entry.done) return entry.value;
  if (!req.body.pendingRequestId) return res.status(400).json({ message: "Pending entry request ID is required" });
  const result = await savePendingStockEntry(req, entry, date);
  invalidateFactoryKpis(companyId);
  return res.json(result);
}

async function finalizePendingBales(req: Request, companyId: number, date: string, ids: number[]) {
  return db.transaction(async (tx) => {
    await lockCompany(tx, "priorityScan", companyId);
    const rows = await tx
      .select()
      .from(factoryPendingBales)
      .where(and(eq(factoryPendingBales.companyId, companyId), inArray(factoryPendingBales.id, ids)))
      .orderBy(factoryPendingBales.id)
      .for("update");
    await validatePendingSelection(req, rows, ids);
    const groups = groupPendingRows(rows);
    const batches = [];
    for (const group of groups.values()) {
      batches.push(await finalizePendingGroup(tx, req, companyId, date, group));
    }
    return { batches };
  });
}

function groupPendingRows(rows: FactoryPendingBale[]) {
  const groups = new Map<string, FactoryPendingBale[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.erpLocationId, row.details.mixBatchId]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return groups;
}
async function validatePendingSelection(req: Request, rows: FactoryPendingBale[], ids: number[]) {
  if (rows.length !== ids.length || rows.some((row) => row.finalizedAt))
    throw new Error("Pending bales already finalized or unavailable");
  for (const location of new Set(rows.map((row) => row.erpLocationId))) {
    if (!(await isFactorySessionLocation(req.session, location)))
      throw new Error("Pending bale location is not available");
    if (await factoryOperationalLocationRefusal(req, location))
      throw new Error("Pending bale location is not available");
  }
}
async function finalizePendingGroup(
  tx: DbTransaction,
  req: Request,
  companyId: number,
  date: string,
  group: FactoryPendingBale[]
) {
  const first = group[0];
  const result = await finalizeStockEntryTx(
    tx,
    {
      companyId,
      erpLocationId: first.erpLocationId,
      mixBatchId: first.details.mixBatchId,
      items: group.map(({ details }) => ({
        productId: details.productId,
        qty: 1,
        weightPerBaleKg: details.weightKg,
        finalizedBy: details.finalizedBy,
        productionPositionId: details.productionPositionId,
      })),
    },
    req,
    date
  );
  if (result.bales.length !== group.length) throw new Error("Pending bale count mismatch");
  for (const [index, bale] of result.bales.entries()) {
    await tx
      .update(factoryPendingBales)
      .set({ finalReference: bale.referenceNumber, finalizedAt: new Date() })
      .where(and(eq(factoryPendingBales.companyId, companyId), eq(factoryPendingBales.id, group[index].id)));
  }
  return {
    ...result,
    totalWeight: result.totalWeight.toNumber(),
    bales: result.bales.map((bale, index) => ({
      ...bale,
      pendingReference: pendingRow(group[index]).referenceNumber,
      logoId: group[index].details.logoId,
    })),
  };
}
