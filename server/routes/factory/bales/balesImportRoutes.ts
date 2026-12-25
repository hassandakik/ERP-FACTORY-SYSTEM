/**
 * factoryBalesRoutes: BalesImport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db, type DbTransaction } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { writeAuditEvent } from "../../../services/audit/auditService";
import {
  assertStockImportAllowedTx,
  RAW_STOCK_IMPORT_AUDIT,
  sendStockImportRefusal,
} from "../../../services/factory/stockImportPolicy";

import { factorySuppliers, factoryContainers, factoryRawStock } from "@shared/schema";
import { eq, and, sql, ilike } from "drizzle-orm";
import { MoneyDecimal, parseMoneyInput } from "../../../lib/money";
import { registerBaleImportTemplateRoute } from "./registerBaleImportTemplateRoute";
import { validateRequest } from "../../../lib/validateRequest";
import { openingRawStockImportInput } from "./balesImportRoutesSchemas";
import { registerOpeningStockRecalcRoute } from "./registerOpeningStockRecalcRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type Decimal from "decimal.js";

/** The OB- container that carries one row of opening stock. */
async function insertOpeningContainerTx({
  supplierId,
  notes,
  row,
  companyId,
  containerNumber,
  kgVal,
  rateVal,
  currency,
  fxRate,
  costPerKgUsd,
}: {
  supplierId: number;
  notes: unknown;
  row: DbTransaction;
  companyId: number;
  containerNumber: string;
  kgVal: Decimal;
  rateVal: Decimal;
  currency: string;
  fxRate: Decimal;
  costPerKgUsd: Decimal;
}) {
  const [container] = await row
    .insert(factoryContainers)
    .values({
      companyId,
      containerNumber,
      supplierId,
      origin: "Opening Import",
      totalKg: String(kgVal),
      ratePerKg: String(rateVal),
      declaredKg: String(kgVal),
      actualReceivedKg: String(kgVal),
      finalPayableAmount: kgVal.times(rateVal).toFixed(),
      differenceKg: "0",
      currencyCode: currency,
      fxRateToUsd: String(fxRate),
      fxRateConfirmed: true,
      ratePerKgUsd: String(costPerKgUsd),
      finalPayableAmountUsd: kgVal.times(costPerKgUsd).toFixed(),
      notes: String(notes || "Opening stock import"),
      status: "OPENING_BALANCE",
    })
    .returning();
  return container;
}

export function registerBalesImportRoutes(app: Express) {
  const openingStockRecalc = registerOpeningStockRecalcRoute(app);
  const { recalcOpeningStockUsage } = openingStockRecalc;

  // Phase 19 C (F7/DI10): Admin/Owner; one transaction that takes the cut-over
  // lock and is refused once the cut-over is applied (409
  // FACTORY_STOCK_IMPORT_AFTER_CUTOVER); a failing row rolls back to its
  // savepoint and is reported, as before; one import audit row per raw-stock
  // row (so the readiness report lists it at spreadsheet cost); the opening
  // usage recalculation runs in the same transaction.
  app.post(
    "/api/factory/import/opening-raw-stock",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(openingRawStockImportInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { items } = req.body;
        if (!Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "No items provided" });
        }

        const result = await db.transaction(async (tx) => {
          await assertStockImportAllowedTx(tx, companyId);
          let imported = 0;
          const errors: string[] = [];

          const existingOBs = await tx
            .select({ containerNumber: factoryContainers.containerNumber })
            .from(factoryContainers)
            .where(
              and(eq(factoryContainers.companyId, companyId), sql`${factoryContainers.containerNumber} LIKE ${"OB-%"}`)
            );

          let nextNum = nextOpeningNumber(existingOBs);

          const importOpeningBalance = async (i: number) => {
            const item = items[i];
            const readSupplier = () => String(item.supplier || "").trim();
            const supplierStr = readSupplier();
            const kgVal = parseMoneyInput(item.kg);
            const rateVal = parseMoneyInput(item.costPerKg);
            const readCurrency = () => String(item.currency || "USD").trim();
            const currency = readCurrency();
            // Never silently default a non-USD row's missing rate to 1 — require it explicitly.
            const resolveRate = () =>
              currency === "USD" ? new MoneyDecimal(1) : parseMoneyInput(item.fxRateToUsd ?? "");
            const fxRate = resolveRate();
            const readOpeningDate = () => String(item.openingDate || "").trim();
            const openingDate = readOpeningDate();

            if (!supplierStr) {
              errors.push(`Row ${i + 1}: supplier is required`);
              return;
            }
            if (!kgVal || kgVal.lte(0)) {
              errors.push(`Row ${i + 1}: kg must be > 0`);
              return;
            }
            if (!rateVal || rateVal.lt(0)) {
              errors.push(`Row ${i + 1}: costPerKg must be >= 0`);
              return;
            }
            if (!currency) {
              errors.push(`Row ${i + 1}: currency is required`);
              return;
            }
            if (!fxRate || fxRate.lte(0)) {
              errors.push(`Row ${i + 1}: fxRateToUsd must be > 0`);
              return;
            }
            if (!openingDate) {
              errors.push(`Row ${i + 1}: openingDate is required`);
              return;
            }

            const [supplier] = await tx
              .select()
              .from(factorySuppliers)
              .where(and(eq(factorySuppliers.companyId, companyId), ilike(factorySuppliers.name, supplierStr)));

            if (!supplier) {
              errors.push(`Row ${i + 1}: supplier "${supplierStr}" not found`);
              return;
            }

            const importRow = async () => {
              try {
                await tx.transaction(async (row) => {
                  // Exact products: a float kg x rate was written whole and rounded by Postgres.
                  const costPerKgUsd = currency === "USD" ? rateVal : rateVal.times(fxRate);
                  const containerNumber = `OB-${String(nextNum).padStart(4, "0")}`;

                  const container = await insertOpeningContainerTx({
                    supplierId: supplier.id,
                    notes: item.notes,
                    row,
                    companyId,
                    containerNumber,
                    kgVal,
                    rateVal,
                    currency,
                    fxRate,
                    costPerKgUsd,
                  });

                  const [rawStock] = await row
                    .insert(factoryRawStock)
                    .values({
                      companyId,
                      containerId: container.id,
                      receivedKg: String(kgVal),
                      usedKg: "0",
                      costPerKg: String(rateVal),
                      costPerKgUsd: String(costPerKgUsd),
                    })
                    .returning({ id: factoryRawStock.id });

                  await writeAuditEvent(
                    {
                      userId: req.session.userId ?? "unknown",
                      username: req.session.username || "unknown",
                      companyId,
                      action: RAW_STOCK_IMPORT_AUDIT.action,
                      tableName: RAW_STOCK_IMPORT_AUDIT.tableName,
                      recordId: rawStock.id,
                      recordIdentifier: `opening raw-stock import: container ${containerNumber}`,
                      metadata: {
                        source: "factory_opening_raw_stock_import",
                        containerId: container.id,
                        supplierId: supplier.id,
                        kg: String(kgVal),
                        costPerKg: String(rateVal),
                        currency,
                        fxRateToUsd: String(fxRate),
                        costPerKgUsd: String(costPerKgUsd),
                        openingDate,
                      },
                    },
                    row
                  );
                });
                nextNum++;
                imported++;
              } catch (err: unknown) {
                errors.push(`Row ${i + 1}: ${getErrorMessage(err)}`);
              }
            };
            await importRow();
          };
          for (let i = 0; i < items.length; i++) await importOpeningBalance(i);

          const finishImport = async () => {
            const recalcStats = imported > 0 ? await recalcOpeningStockUsage(companyId, tx) : null;
            return { imported, errors, recalcStats };
          };
          return await finishImport();
        });

        res.json(result);
      } catch (error: unknown) {
        if (sendStockImportRefusal(res, error)) return;
        logger.error("Error importing opening raw stock:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
  registerBaleImportTemplateRoute(app);

  // ───────────────────────────────────────────────
  // Factory Daybook
  // ───────────────────────────────────────────────
}

function nextOpeningNumber(existingOBs: { containerNumber: string }[]) {
  let nextNum = 1;
  for (const c of existingOBs) {
    const parts = c.containerNumber.split("-");
    const num = parseInt(parts[parts.length - 1]) || 0;
    if (num >= nextNum) nextNum = num + 1;
  }
  return nextNum;
}
