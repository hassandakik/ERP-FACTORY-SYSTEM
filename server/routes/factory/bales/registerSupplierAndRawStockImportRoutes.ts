// Extracted from ./balesImportRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { sendStockImportRefusal } from "../../../services/factory/stockImportPolicy";
import { requestRole } from "../../../services/accounting/account/accountHistoryPolicy";
import {
  createFactorySupplierTx,
  updateFactorySupplierTx,
} from "../../../services/factory/suppliers/crud/factorySupplierWrites";
import { factorySuppliers } from "@shared/schema";
import { and, eq, ilike } from "drizzle-orm";
import { validateRequest } from "../../../lib/validateRequest";
import { rawStockImportInput, supplierImportInput } from "./balesImportRoutesSchemas";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { importRawStockTx } from "../../../services/factory/bales/importRawStock";

export function registerSupplierAndRawStockImportRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // Factory Import API Endpoints
  // ───────────────────────────────────────────────

  app.post(
    "/api/factory/import/suppliers",
    requireAuth,
    validateRequest(supplierImportInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { suppliers: supplierList } = req.body;
        if (!Array.isArray(supplierList) || supplierList.length === 0) {
          return res.status(400).json({ message: "No suppliers provided" });
        }

        let imported = 0;
        let updated = 0;
        const errors: string[] = [];

        for (let i = 0; i < supplierList.length; i++) {
          const s = supplierList[i];
          try {
            if (!s.name || !s.name.trim()) {
              errors.push(`Row ${i + 1}: Name is required`);
              continue;
            }

            const [existing] = await db
              .select()
              .from(factorySuppliers)
              .where(and(eq(factorySuppliers.companyId, companyId), ilike(factorySuppliers.name, s.name.trim())));

            // Wave 16 (B): each row is written and audited in its own
            // transaction under the history rules (factorySupplierWrites.ts).
            const actor = {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              role: requestRole(req),
            };
            if (existing) {
              await db.transaction((tx) =>
                updateFactorySupplierTx(
                  tx,
                  companyId,
                  existing.id,
                  {
                    openingBalance: s.openingBalance || existing.openingBalance,
                    contactPerson: s.contactPerson !== undefined ? s.contactPerson : existing.contactPerson,
                    phone: s.phone !== undefined ? s.phone : existing.phone,
                    email: s.email !== undefined ? s.email : existing.email,
                  },
                  actor,
                  "import"
                )
              );
              updated++;
            } else {
              await db.transaction((tx) =>
                createFactorySupplierTx(
                  tx,
                  companyId,
                  {
                    name: s.name.trim(),
                    openingBalance: s.openingBalance ? String(s.openingBalance) : "0",
                    contactPerson: s.contactPerson || null,
                    phone: s.phone || null,
                    email: s.email || null,
                  },
                  actor
                )
              );
              imported++;
            }
          } catch (err: unknown) {
            errors.push(`Row ${i + 1}: ${getErrorMessage(err)}`);
          }
        }

        res.json({ imported, updated, errors });
      } catch (error: unknown) {
        logger.error("Error importing suppliers:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // Wave 18 C (owner decision): the raw-stock and bale imports create stock
  // value from a spreadsheet with no journal. Admin/Owner only (Developer
  // passes); refused once the perpetual cut-over is applied (409
  // FACTORY_STOCK_IMPORT_AFTER_CUTOVER: stock enters through costed receipts
  // and mixes); one transaction with the audit rows in it (a failing row is
  // rolled back to its savepoint and reported, as before); the readiness
  // report lists what they brought in at the spreadsheet's cost.
  app.post(
    "/api/factory/import/raw-stock",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(rawStockImportInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { items } = req.body;
        if (!Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "No items provided" });
        }

        const result = await db.transaction((tx) =>
          importRawStockTx(tx, companyId, items, {
            userId: req.session.userId ?? "unknown",
            username: req.session.username || "unknown",
          })
        );

        res.json(result);
      } catch (error: unknown) {
        if (sendStockImportRefusal(res, error)) return;
        logger.error("Error importing raw stock:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
