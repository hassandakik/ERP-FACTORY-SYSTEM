import type { Request } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { factoryPendingBales, type FactoryPendingBale } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { lockCompany } from "../../../lib/companyLocks";
import { isFactorySessionLocation } from "../../helpers/companyOwnership";
import { factoryOperationalLocationRefusal } from "../operationalLocationPolicy";
import { pendingRow } from "./pendingBaleStore";
import type { FinalizeStockEntry } from "./stockEntryTypes";

/** Turns the chosen pending bales into stock, all or none. */
export async function finalizePendingBales(
  req: Request,
  companyId: number,
  date: string,
  ids: number[],
  finalize: FinalizeStockEntry
) {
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
      batches.push(await finalizePendingGroup(tx, { req, companyId, date, finalize }, group));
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
  { req, companyId, date, finalize }: { req: Request; companyId: number; date: string; finalize: FinalizeStockEntry },
  group: FactoryPendingBale[]
) {
  const first = group[0];
  const result = await finalize(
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
