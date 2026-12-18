import { factoryOperationalLocationPolicy } from "../../../services/factory/operationalLocationPolicy";
import { operationalLocationAllowed, BEIRUT_PORT_ONLY_MESSAGE } from "@shared/factoryOperationalLocation";
// Extracted from ./factoryStockAllocationV3Routes.ts
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../../db";
import { factoryV3Loads, factoryV3LoadBales, factoryBales } from "@shared/schema";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  stringParam,
  validateRequest,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { getCompanyId, getUserInfo } from "./registerStockAllocationV3LoadRoutes";

const scanBaleInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ scanCode: z.string().nullable().optional(), bypass: z.boolean().nullable().optional() }),
} satisfies RequestSchemas;

const removeLoadBaleInput = {
  params: z.strictObject({ id: stringParam, baleId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerStockAllocationV3LoadBaleRoutes(app: Express) {
  // ──────────────────────────────────────────────────────────────
  // POST /api/factory/v3/loads/:id/bales — scan bale into load
  // Same matching logic as existing system: referenceNumber, baleCode, articleCode
  // ──────────────────────────────────────────────────────────────
  app.post(
    "/api/factory/v3/loads/:id/bales",
    requireAuth,
    validateRequest(scanBaleInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const loadId = parseId(req.params.id);
        if (loadId === null) return res.status(400).json({ message: "Invalid id" });
        const { scanCode, bypass } = req.body;
        if (!scanCode) return res.status(400).json({ message: "scanCode is required" });

        const [load] = await db
          .select()
          .from(factoryV3Loads)
          .where(and(eq(factoryV3Loads.id, loadId), eq(factoryV3Loads.companyId, companyId)));
        if (!load) return res.status(404).json({ message: "Load not found" });
        if (load.status !== "loading")
          return res.status(400).json({ message: "Can only scan bales into a load that is currently Loading" });

        const locationPolicy = await factoryOperationalLocationPolicy(req);
        if (locationPolicy.restricted && locationPolicy.allowedLocationId === null)
          return res.status(403).json({ message: BEIRUT_PORT_ONLY_MESSAGE });
        const scanLower = scanCode.toLowerCase().trim();

        type ScannedBaleRow = {
          id: number;
          baleCode: string;
          referenceNumber: string;
          articleCode: string;
          productName: string;
          weightKg: string;
          status: string;
        };

        // Find the bale by referenceNumber, baleCode, articleCode (pick ONE bale — prefer IN_STOCK)
        const balesFound = await db.execute(sql`
        SELECT id, bale_code AS "baleCode", reference_number AS "referenceNumber",
               article_code AS "articleCode", product_name AS "productName",
               weight_kg AS "weightKg", status
        FROM factory_bales
        WHERE company_id = ${companyId}
          ${locationPolicy.restricted ? sql`AND erp_location_id = ${locationPolicy.allowedLocationId}` : sql``}
          AND (
            LOWER(reference_number) = ${scanLower}
            OR LOWER(bale_code) = ${scanLower}
          )
        ORDER BY
          CASE status WHEN 'IN_STOCK' THEN 0 WHEN 'RESERVED_FOR_ORDER' THEN 1 ELSE 2 END
        LIMIT 1
      `);

        const resolveBale = async () => {
          let bale = balesFound.rows[0] as ScannedBaleRow | undefined;

          // If not found by ref/baleCode, try articleCode (adds one IN_STOCK bale of that article)
          if (!bale) {
            const byArticle = await db.execute(sql`
          SELECT id, bale_code AS "baleCode", reference_number AS "referenceNumber",
                 article_code AS "articleCode", product_name AS "productName",
                 weight_kg AS "weightKg", status
          FROM factory_bales
          WHERE company_id = ${companyId}
            ${locationPolicy.restricted ? sql`AND erp_location_id = ${locationPolicy.allowedLocationId}` : sql``}
            AND LOWER(article_code) = ${scanLower}
            AND status = 'IN_STOCK'
          ORDER BY id
          LIMIT 1
        `);
            bale = byArticle.rows[0] as ScannedBaleRow | undefined;
          }
          return bale;
        };
        const bale = await resolveBale();

        if (!bale) return res.status(404).json({ message: `No bale found for scan code: ${scanCode}` });

        // Block if already SOLD/SHIPPED
        if (["SOLD", "SHIPPED", "LOST"].includes(bale.status)) {
          return res
            .status(400)
            .json({ message: `Bale ${bale.referenceNumber} is already ${bale.status} and cannot be loaded` });
        }

        // Warn if already in this v3 load (not removed)
        const alreadyInLoad = await db.execute(sql`
        SELECT id FROM factory_v3_load_bales
        WHERE load_id = ${loadId} AND bale_id = ${bale.id} AND removed_at IS NULL
      `);
        const checkExistingLoad = () => {
          if (alreadyInLoad.rows.length > 0) {
            return { value: res.status(400).json({ message: `Bale ${bale.referenceNumber} is already in this load` }) };
          }

          // Warn if RESERVED_FOR_ORDER (old system) — allow bypass
          if (bale.status === "RESERVED_FOR_ORDER" && !bypass) {
            return {
              value: res.status(409).json({
                code: "RESERVED_WARNING",
                message: `Bale ${bale.referenceNumber} is reserved for another loading order. Scan again to confirm.`,
                bale,
              }),
            };
          }
          return null;
        };
        const checkExistingLoadResult = checkExistingLoad();
        if (checkExistingLoadResult) return checkExistingLoadResult.value;

        // Warn if bale is already in another active v3 load (not removed)
        const inOtherV3 = await db.execute(sql`
        SELECT lb.id, l.load_name AS "loadName"
        FROM factory_v3_load_bales lb
        JOIN factory_v3_loads l ON l.id = lb.load_id
        WHERE lb.bale_id = ${bale.id}
          AND lb.removed_at IS NULL
          AND lb.load_id <> ${loadId}
          AND l.status IN ('expected_to_load', 'loading')
          AND l.company_id = ${companyId}
        LIMIT 1
      `);
        const otherV3 = inOtherV3.rows[0];
        if (otherV3 && !bypass) {
          return res.status(409).json({
            code: "OTHER_V3_LOAD_WARNING",
            message: `Bale ${bale.referenceNumber} is already assigned to v3 load "${otherV3.loadName}". Scan again to confirm.`,
            bale,
          });
        }

        const user = getUserInfo(req);
        const selectedBale = bale;
        const [added] = await db.transaction(async (tx) => {
          const [locked] = await tx
            .select({ status: factoryBales.status, erpLocationId: factoryBales.erpLocationId })
            .from(factoryBales)
            .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, selectedBale.id)))
            .for("update");
          if (
            !locked ||
            locked.status === "LOST" ||
            locked.status !== selectedBale.status ||
            !operationalLocationAllowed(locationPolicy, locked.erpLocationId)
          )
            return [];
          return tx
            .insert(factoryV3LoadBales)
            .values({
              loadId,
              baleId: selectedBale.id,
              baleReference: selectedBale.referenceNumber || selectedBale.baleCode,
              articleCode: selectedBale.articleCode,
              productName: selectedBale.productName,
              weightKg: selectedBale.weightKg,
              phase: "scanned",
              addedBy: user.id,
              addedByName: user.name,
            })
            .returning();
        });
        if (!added)
          return res.status(409).json({ message: "Bale status changed or is lost; please check the REF again." });

        res.status(201).json({ ...added, baleStatus: bale.status });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // ──────────────────────────────────────────────────────────────
  // DELETE /api/factory/v3/loads/:id/bales/:baleId — soft-remove
  // ──────────────────────────────────────────────────────────────
  app.delete(
    "/api/factory/v3/loads/:id/bales/:baleId",
    requireAuth,
    validateRequest(removeLoadBaleInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const loadId = parseId(req.params.id);
        if (loadId === null) return res.status(400).json({ message: "Invalid id" });
        const lbId = parseId(req.params.baleId);
        if (lbId === null) return res.status(400).json({ message: "Invalid id" });

        const [load] = await db
          .select()
          .from(factoryV3Loads)
          .where(and(eq(factoryV3Loads.id, loadId), eq(factoryV3Loads.companyId, companyId)));
        if (!load) return res.status(404).json({ message: "Load not found" });
        if (load.status === "finalized")
          return res.status(400).json({ message: "Cannot remove bales from a finalized load" });

        const user = getUserInfo(req);
        await db
          .update(factoryV3LoadBales)
          .set({ removedAt: new Date(), removedBy: user.id, removedByName: user.name })
          .where(and(eq(factoryV3LoadBales.id, lbId), eq(factoryV3LoadBales.loadId, loadId)));

        res.json({ ok: true });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );
}
