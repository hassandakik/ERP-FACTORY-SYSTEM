/**
 * factoryContainersRoutes: FactoryContainerImport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { getClientDate } from "../../../lib/dateUtils";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
import { factoryDocumentRate } from "../../../services/factory/factoryDocumentFxRate";
import { toMoney } from "../../../lib/money";
import { syncContainerCommissionJournalTx } from "../../../services/factory/containerCommissionJournal";
import { factorySuppliers, factoryContainers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { validateRequest } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import {
  importContainersInput,
  parseImportRow,
  containerImportDescriptionParts,
} from "../../../services/factory/containers/containerImportRows";

export function registerFactoryContainerImportRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // 4b. Factory Containers - Excel Import
  // ───────────────────────────────────────────────

  app.post(
    "/api/factory/containers/import-excel",
    requireAuth,
    validateRequest(importContainersInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { rows } = req.body;
        const hasRowsImport = () => !Array.isArray(rows) || rows.length === 0;
        if (hasRowsImport()) {
          return res.status(400).json({ message: "No rows to import" });
        }

        const allSuppliers = await db.select().from(factorySuppliers).where(eq(factorySuppliers.companyId, companyId));

        const supplierMap = new Map<string, number>();
        allSuppliers.forEach((s) => supplierMap.set(s.name.toLowerCase().trim(), s.id));

        const results = [];
        const errors: string[] = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const rowNum = i + 1;
          try {
            const matchesContainerNumber = () => !row.containerNumber || !row.containerNumber.trim();
            if (matchesContainerNumber()) {
              errors.push(`Row ${rowNum}: Missing container number`);
              continue;
            }
            const parsedRow = parseImportRow(row, rowNum);
            if ("error" in parsedRow) {
              errors.push(parsedRow.error);
              continue;
            }
            const { status, currencyCode, ratePerKg, totalKg, fxSource, manualRate } = parsedRow;
            const today = getClientDate(req);
            const importDate = row.arrivalDate || today;

            // Phase 19 C (M2): the recorded factory rate on or before the row's date
            // (a manual row rate is used only where one exists); the row is refused
            // otherwise. It used to fetch an external rate and mark it confirmed.
            let fxRate: number;
            try {
              const resolveManualRateRateConfirmed = () =>
                manualRate !== null ? { rate: manualRate, confirmed: true } : undefined;
              fxRate = toMoney(
                (await factoryDocumentRate(db, companyId, currencyCode, importDate, resolveManualRateRateConfirmed()))
                  .rate
              ).toNumber();
            } catch (fxErr: unknown) {
              errors.push(`Row ${rowNum} (${row.containerNumber}): ${getErrorMessage(fxErr)}`);
              continue;
            }
            await db.transaction(async (tx) => {
              let supplierId: number | null = null;
              if (row.supplierName && row.supplierName.trim()) {
                const key = row.supplierName.toLowerCase().trim();
                const knownSupplierId = supplierMap.get(key);
                if (knownSupplierId !== undefined) {
                  supplierId = knownSupplierId;
                } else {
                  const [newSupplier] = await tx
                    .insert(factorySuppliers)
                    .values({
                      companyId,
                      name: row.supplierName.trim(),
                      isActive: true,
                    })
                    .returning();
                  supplierMap.set(key, newSupplier.id);
                  supplierId = newSupplier.id;
                }
              }

              const ratePerKgUsd = currencyCode === "USD" ? ratePerKg : ratePerKg * fxRate;

              const commAmt = row.commissionAmount ? String(toMoney(row.commissionAmount).toNumber()) : "0";
              const commCcy = (row.commissionCurrencyCode || "USD").toUpperCase();

              const [container] = await tx
                .insert(factoryContainers)
                .values({
                  companyId,
                  containerNumber: row.containerNumber.trim(),
                  supplierId,
                  origin: row.origin || null,
                  totalKg: totalKg ? String(totalKg) : null,
                  ratePerKg: ratePerKg ? String(ratePerKg) : null,
                  currencyCode,
                  fxRateToUsd: String(fxRate),
                  fxRateToUsdImport: String(fxRate),
                  fxRateSource: fxSource,
                  fxRateDateImport: importDate,
                  ratePerKgUsd: String(ratePerKgUsd),
                  // A recorded dated rate (or the row's own rate checked against one).
                  fxRateConfirmed: true,
                  arrivalDate: row.arrivalDate || null,
                  notes: row.notes || null,
                  status,
                  commissionAmount: commAmt,
                  commissionCurrencyCode: commCcy,
                })
                .returning();

              const excelDescParts = containerImportDescriptionParts({
                containerNumber: container.containerNumber,
                supplierName: row.supplierName,
                totalKg,
                ratePerKg,
                currencyCode,
              });
              await writeDaybookEntry(tx, {
                companyId,
                txDate: container.arrivalDate || importDate,
                txType: "CONTAINER_IMPORT",
                referenceId: container.id,
                referenceTable: "factory_containers",
                description: excelDescParts.join(" · "),
                currencyCode: container.currencyCode || "USD",
                amountCurrency: ratePerKg * totalKg,
                fxRateToUsd: fxRate,
              });

              // Wave 8.4 continuation: the imported commission is journalled with the container.
              await syncContainerCommissionJournalTx(tx, companyId, container.id);

              results.push(container);
            });
          } catch (err: unknown) {
            errors.push(`Row ${rowNum} (${row.containerNumber || "unknown"}): ${getErrorMessage(err)}`);
          }
        }

        res.json({
          imported: results.length,
          errors,
          total: rows.length,
        });
      } catch (error: unknown) {
        logger.error("Error importing containers from Excel:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
