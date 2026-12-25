import type { Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { logAudit } from "../../../routes/helpers/_helpers";
import { stockItems } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";
import {
  finishStockItemEditCaptureTx,
  stockItemEditRecorder,
  updateStockItemFieldsTx,
} from "../../inventory/stockItemEditCapture";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export async function updateStockItemNamesByCode(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return sendNoCompanySelected(res);

    const inputRows = req.body?.rows as Array<{ code?: unknown; newName?: unknown }> | undefined;
    if (!Array.isArray(inputRows) || inputRows.length === 0) {
      return res.status(400).json({ message: "rows must be a non-empty array" });
    }
    if (inputRows.length > 5000) {
      return res.status(400).json({ message: "A maximum of 5,000 rows can be updated at once" });
    }

    const rows = inputRows.map((row, index) => ({
      row: index + 1,
      code: String(row?.code ?? "").trim(),
      newName: String(row?.newName ?? "").trim(),
    }));
    const invalidRows = rows.filter((row) => !row.code || !row.newName || row.newName.length > 500);
    if (invalidRows.length > 0) {
      return res.status(400).json({
        message: "Every row requires a code and a new name of 500 characters or fewer",
        invalidRows: invalidRows.map((row) => row.row),
      });
    }

    const seen = new Set<string>();
    const duplicateCodes = new Set<string>();
    for (const row of rows) {
      const key = row.code.toLowerCase();
      if (seen.has(key)) duplicateCodes.add(row.code);
      seen.add(key);
    }
    if (duplicateCodes.size > 0) {
      return res.status(400).json({
        message: "Duplicate item codes were found in the upload",
        duplicateCodes: Array.from(duplicateCodes),
      });
    }

    const existingItems = await db
      .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name })
      .from(stockItems)
      .where(and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)));
    const itemByCode = new Map(existingItems.map((item) => [item.code.trim().toLowerCase(), item]));

    const notFoundCodes: string[] = [];
    const changed: Array<{ id: number; code: string; oldName: string; newName: string }> = [];
    let unchanged = 0;

    const recorder = stockItemEditRecorder("POST /api/stock-items/update-names-by-code");
    await db.transaction(async (tx) => {
      for (const row of rows) {
        const item = itemByCode.get(row.code.toLowerCase());
        if (!item) {
          notFoundCodes.push(row.code);
          continue;
        }
        if (item.name === row.newName) {
          unchanged++;
          continue;
        }

        if (recorder.active) {
          // Factory LAN server: recorded for the cloud (owner decision 2026-11-02).
          await updateStockItemFieldsTx(tx, recorder, item.id, { name: row.newName });
        } else {
          await tx
            .update(stockItems)
            .set({ name: row.newName })
            .where(and(eq(stockItems.id, item.id), eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)));
        }
        changed.push({ id: item.id, code: item.code, oldName: item.name, newName: row.newName });
        // Phase 21 (B): each rename's audit row commits with the renames.
        await logAudit(
          {
            userId: getSessionUserId(req),
            username: req.session.username || "unknown",
            companyId,
            action: "update",
            tableName: "stock_items",
            recordId: item.id,
            recordIdentifier: `${item.code} - ${row.newName}`,
            changes: { name: { old: item.name, new: row.newName } },
          },
          tx
        );
      }
      await finishStockItemEditCaptureTx(tx, req, recorder);
    });

    return res.json({
      message: `Name update complete: ${changed.length} updated, ${unchanged} unchanged, ${notFoundCodes.length} code(s) not found`,
      updated: changed.length,
      unchanged,
      notFound: notFoundCodes.length,
      notFoundCodes,
    });
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}
