// Extracted from ./bankAssetRoutes.ts
import type { Express } from "express";
import { z } from "zod";
import { errorStatus, getErrorMessage } from "../../lib/httpHandlers";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { db, pool } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { logAudit } from "../helpers/_helpers";
import { registerBankAccountRoutes } from "./bankAccountRoutes";
import { fixedAssets, insertFixedAssetSchema } from "@shared/schema";
import { buildAuditChanges } from "../../services/audit";
import { toMoney } from "../../lib/money";
import { getSessionUserId } from "../../lib/requestContext";

// The fixed_assets columns as JSON types; the handler still parses with insertFixedAssetSchema.
const nullableString = z.string().nullable().optional();

const createFixedAssetInput = {
  query: emptyQuery,
  body: z.strictObject({
    // Ignored: the asset always belongs to the active company.
    companyId: z.number().nullable().optional(),
    code: z.string(),
    name: z.string(),
    category: z.string(),
    purchaseDate: z.string(),
    purchaseAmount: z.string(),
    purchaseNativeAmount: nullableString,
    purchaseCurrency: nullableString,
    purchaseHistoricalRate: nullableString,
    purchaseBaseAmount: nullableString,
    depreciationMethod: z.string(),
    usefulLife: z.number().nullable().optional(),
    openingBalance: nullableString,
    active: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export function registerFixedAssetRoutes(app: Express) {
  // Bank account master routes first (their registration order is unchanged).
  registerBankAccountRoutes(app);

  // Cash/bank revaluation is handled earlier by accountCurrencyRoutes.
  // Fixed Assets
  app.get("/api/fixed-assets", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return res.status(400).json({ message: "No company selected" });
      }
      const assets = await storage.getAllFixedAssets(companyId);

      // Compute historical cost/depreciation from voucher entries using base currency amounts.
      // COALESCE(base_debit_amount, debit_amount): historical USD cost (post-backfill); falls
      // back to debit_amount for legacy rows.
      const assetIds = assets.map((a) => a.id);
      const assetHistMap = new Map<number, { historicalCostBase: number; historicalDepreciationBase: number }>();
      if (assetIds.length > 0) {
        const histRows = await pool.query<{
          fixed_asset_id: string;
          hist_debit: string;
          hist_credit: string;
        }>(
          `SELECT ve.fixed_asset_id,
                  COALESCE(SUM(COALESCE(ve.base_debit_amount,  ve.debit_amount)::numeric),  0) AS hist_debit,
                  COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount)::numeric), 0) AS hist_credit
           FROM voucher_entries ve
           JOIN vouchers v ON ve.voucher_id = v.id
           WHERE ve.fixed_asset_id = ANY($1::int[])
             AND v.deleted_at IS NULL
             AND v.optional = false
           GROUP BY ve.fixed_asset_id`,
          [assetIds]
        );
        for (const row of histRows.rows) {
          assetHistMap.set(parseInt(row.fixed_asset_id), {
            historicalCostBase: toMoney(row.hist_debit).toNumber(),
            historicalDepreciationBase: toMoney(row.hist_credit).toNumber(),
          });
        }
      }

      // Transform to match frontend expectations (assetCode, assetName) and add historical fields
      const transformedAssets = assets.map((asset) => {
        const hist = assetHistMap.get(asset.id) || { historicalCostBase: 0, historicalDepreciationBase: 0 };
        return {
          ...asset,
          assetCode: asset.code,
          assetName: asset.name,
          historicalCostBase: hist.historicalCostBase,
          historicalDepreciationBase: hist.historicalDepreciationBase,
        };
      });
      res.json(transformedAssets);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post("/api/fixed-assets", requireAuth, validateRequest(createFixedAssetInput), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      // The asset always belongs to the active company; a companyId in the body
      // used to be trusted, so an asset could be created in any tenant.
      const parsed = insertFixedAssetSchema.parse({ ...req.body, companyId });

      // Check for duplicate code
      const existing = await storage.getFixedAssetByCode(parsed.code);
      if (existing) {
        return res.status(400).json({ message: "Fixed asset code already exists" });
      }

      // Validate useful life is required when depreciation method is not "None"
      if (parsed.depreciationMethod !== "None" && (!parsed.usefulLife || parsed.usefulLife <= 0)) {
        return res.status(400).json({
          message: "Useful life (years) is required and must be greater than 0 when depreciation method is not 'None'",
        });
      }

      // Wave 16 (B): the asset and its opening are audited in the same
      // transaction (the opening-balance lock refuses a non-zero opening after
      // a close).
      const asset = await db.transaction(async (tx) => {
        const [created] = await tx.insert(fixedAssets).values(parsed).returning();
        await logAudit(
          {
            userId: getSessionUserId(req),
            username: req.session.username || "unknown",
            companyId,
            action: "create",
            tableName: "fixed_assets",
            recordId: created.id,
            recordIdentifier: created.name,
            changes: buildAuditChanges(null, created, [
              "code",
              "name",
              "category",
              "purchaseDate",
              "purchaseAmount",
              "openingBalance",
            ]),
          },
          tx
        );
        return created;
      });
      res.status(201).json(asset);
    } catch (error: unknown) {
      res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
    }
  });
}
