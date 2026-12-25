// Extracted from ./spContainerRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  spContainerLines,
  spContainers,
  type SpOffloadCharge,
  spOffloadCharges,
  spOffloads,
  spPrepaidCharges,
  spStockMovements,
  stockItems,
} from "@shared/schema";
import { resultRows } from "../../../lib/queryResult";
import { requireSpCompany } from "../spHelpers";
import { plusMoney, toMoney } from "../../../lib/money";
import { sendVoucherCorrectionRefusal } from "../../../services/factory/factoryVoucherCorrection";
import { PostingValidationError } from "../../../services/accounting/centralPostingEngine";
import { registerSpContainerUpdateRoutes } from "./registerSpContainerUpdateRoutes";

/** The container's latest offload that was not reversed. */
const standingOffload = (companyId: number, containerId: number) =>
  db
    .select()
    .from(spOffloads)
    .where(
      and(
        eq(spOffloads.containerId, containerId),
        eq(spOffloads.companyId, companyId),
        sql`NOT EXISTS (SELECT 1 FROM sp_offload_reversals r WHERE r.company_id = ${spOffloads.companyId} AND r.offload_id = ${spOffloads.id})`
      )
    )
    .orderBy(desc(spOffloads.id))
    .limit(1);

/** The container's stock movements, without those of a reversed offload. */
const standingMovements = (companyId: number, containerId: number) =>
  db
    .select()
    .from(spStockMovements)
    .where(
      and(
        eq(spStockMovements.containerId, containerId),
        eq(spStockMovements.companyId, companyId),
        sql`${spStockMovements.sourceType} IS DISTINCT FROM 'offload_reversed'`
      )
    );

function registerSpContainerReadRoute(app: Express) {
  app.get("/api/sp/containers/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const id = parseInt(req.params.id);
      if (!id) return res.status(400).json({ message: "Invalid id" });

      const [container] = await db
        .select()
        .from(spContainers)
        .where(and(eq(spContainers.id, id), eq(spContainers.companyId, companyId)));

      if (!container) return res.status(404).json({ message: "Container not found" });

      const linkedLines = await db
        .select({ line: spContainerLines, currentName: stockItems.name })
        .from(spContainerLines)
        .leftJoin(stockItems, and(eq(stockItems.id, spContainerLines.stockItemId), eq(stockItems.companyId, companyId)))
        .where(and(eq(spContainerLines.containerId, id), eq(spContainerLines.companyId, companyId)))
        .orderBy(asc(spContainerLines.id));
      const lines = linkedLines.map(({ line, currentName }) => ({
        ...line,
        description: currentName ?? line.description,
      }));

      const prepaid = await db
        .select()
        .from(spPrepaidCharges)
        .where(and(eq(spPrepaidCharges.containerId, id), eq(spPrepaidCharges.companyId, companyId)))
        .orderBy(asc(spPrepaidCharges.createdAt));

      const [offload] = await standingOffload(companyId, id);

      let offloadCharges: SpOffloadCharge[] = [];
      if (offload) {
        offloadCharges = await db
          .select()
          .from(spOffloadCharges)
          .where(and(eq(spOffloadCharges.companyId, companyId), eq(spOffloadCharges.offloadId, offload.id)));
      }

      const movements = await standingMovements(companyId, id);

      res.json({ ...container, lines, prepaid, offload: offload || null, offloadCharges, movements });
    } catch (error: unknown) {
      if (sendVoucherCorrectionRefusal(res, error)) return;
      if (error instanceof PostingValidationError)
        return res.status(400).json({ code: error.code, message: error.message });
      sendHttpError(res, error);
    }
  });
}

export function registerSpContainerDetailRoutes(app: Express) {
  registerSpContainerUpdateRoutes(app);

  registerSpContainerReadRoute(app);

  // GET /api/sp/containers/:id/line-preview — enriched per-line preview with alias resolution
  app.get("/api/sp/containers/:id/line-preview", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const id = parseInt(req.params.id);
      if (!id) return res.status(400).json({ message: "Invalid id" });

      const [container] = await db
        .select()
        .from(spContainers)
        .where(and(eq(spContainers.id, id), eq(spContainers.companyId, companyId)));

      if (!container) return res.status(404).json({ message: "Container not found" });

      const linkedLines = await db
        .select({ line: spContainerLines, currentName: stockItems.name })
        .from(spContainerLines)
        .leftJoin(stockItems, and(eq(stockItems.id, spContainerLines.stockItemId), eq(stockItems.companyId, companyId)))
        .where(and(eq(spContainerLines.containerId, id), eq(spContainerLines.companyId, companyId)))
        .orderBy(asc(spContainerLines.id));
      const lines = linkedLines.map(({ line, currentName }) => ({
        ...line,
        description: currentName ?? line.description,
      }));

      type SpContainerAliasRow = {
        alias_code: string;
        stock_item_id: number;
        item_code: string;
        item_name: string;
      };
      const aliasResult = await db.execute(sql`
        SELECT a.alias_code, a.stock_item_id, si.code AS item_code, si.name AS item_name
        FROM stock_item_code_aliases a
        JOIN stock_items si ON si.id = a.stock_item_id
        WHERE a.company_id = ${companyId}
      `);
      const aliasMap = new Map<string, { stockItemId: number; itemCode: string; itemName: string }>();
      for (const row of resultRows<SpContainerAliasRow>(aliasResult)) {
        aliasMap.set(row.alias_code, {
          stockItemId: row.stock_item_id,
          itemCode: row.item_code,
          itemName: row.item_name,
        });
      }

      const discountFactor = 1 - toMoney(container.discountPct).toNumber() / 100;
      const totalQty = lines.reduce((s, l) => plusMoney(s, l.qty), 0);

      const enriched = lines.map((l) => {
        const alias = aliasMap.get(l.articleCode);
        const qty = toMoney(l.qty).toNumber();
        const unitRate = toMoney(l.unitRateUsd).toNumber();
        const discountedBaseRate = unitRate * discountFactor;
        return {
          id: l.id,
          articleCode: l.articleCode,
          description: l.description,
          qty,
          unitRateUsd: unitRate,
          discountedBaseRate,
          totalBaseUsd: discountedBaseRate * qty,
          lineProportion: totalQty > 0 ? qty / totalQty : 0,
          aliasResolved: !!alias,
          stockItemId: alias?.stockItemId ?? null,
          stockItemCode: alias?.itemCode ?? null,
          stockItemName: alias?.itemName ?? null,
        };
      });

      res.json({
        lines: enriched,
        totalQty,
        discountFactor,
        discountPct: container.discountPct,
        unmappedCount: enriched.filter((l) => !l.aliasResolved).length,
      });
    } catch (error: unknown) {
      if (sendVoucherCorrectionRefusal(res, error)) return;
      if (error instanceof PostingValidationError)
        return res.status(400).json({ code: error.code, message: error.message });
      sendHttpError(res, error);
    }
  });
}
