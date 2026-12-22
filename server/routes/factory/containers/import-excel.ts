/**
 * factoryContainersRoutes: FactoryContainerImport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { getClientDate } from "../../../lib/dateUtils";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { writeDaybookEntry } from "../helpers/_helpers";
import { factoryDocumentRate } from "../../../services/factory/factoryDocumentFxRate";
import { parseMoneyInput, toMoney } from "../../../lib/money";
import { syncContainerCommissionJournalTx } from "../../../services/factory/containerCommissionJournal";
import { factorySuppliers, factoryContainers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";

// Rows come from the client's Excel mapper (all strings). The handler checks
// each row and reports per-row errors, so the values stay loosely typed here.
const cell = z.string().nullable().optional();
const importContainersInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: z
      .array(
        z.strictObject({
          containerNumber: cell,
          supplierName: cell,
          origin: cell,
          totalKg: cell,
          ratePerKg: cell,
          currencyCode: cell,
          fxRateToUsd: cell,
          fxSource: cell,
          arrivalDate: cell,
          notes: cell,
          status: cell,
          commissionAmount: cell,
          commissionCurrencyCode: cell,
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

/** Daybook description parts of an imported container: number, supplier, kg and rate when present. */
function containerImportDescriptionParts(input: {
  containerNumber: string;
  supplierName: string | null | undefined;
  totalKg: number;
  ratePerKg: number;
  currencyCode: string;
}) {
  const { containerNumber, supplierName, totalKg, ratePerKg, currencyCode } = input;
  return [
    containerNumber,
    supplierName?.trim() || null,
    totalKg > 0 ? `${totalKg.toLocaleString()} kg` : null,
    ratePerKg > 0 ? `${ratePerKg} ${currencyCode}/kg` : null,
  ].filter(Boolean);
}

const VALID_STATUSES = ["PENDING", "IN_TRANSIT", "AVAILABLE", "OFFLOADED"];
const VALID_CURRENCIES = ["USD", "EUR", "AUD", "LBP", "GBP", "XOF", "XAF", "CFA"];

type ImportRow = NonNullable<z.infer<typeof importContainersInput.body>["rows"]>[number];
type RowError = { error: string };
type ImportFx = { fxSource: "manual" | "auto"; manualRate: number | null };
type ParsedImportRow = ImportFx & { status: string; currencyCode: string; ratePerKg: number; totalKg: number };

/** The row's FX source and, for a MANUAL row, its own rate to USD. */
function parseImportFx(row: ImportRow, rowNum: number, currencyCode: string): RowError | ImportFx {
  const fxSource = (row.fxSource || "").toUpperCase() === "MANUAL" ? "manual" : "auto";
  let manualRate: number | null = null;
  if (fxSource === "manual" && row.fxRateToUsd) {
    const parsedManualRate = toMoney(row.fxRateToUsd).toNumber();
    if (currencyCode !== "USD" && !(parsedManualRate > 0)) {
      return { error: `Row ${rowNum} (${row.containerNumber}): Invalid manual fxRateToUsd for ${currencyCode}` };
    }
    manualRate = parsedManualRate;
  } else if (fxSource === "manual") {
    return { error: `Row ${rowNum} (${row.containerNumber}): fxSource is MANUAL but fxRateToUsd was not provided` };
  }
  return { fxSource, manualRate };
}

/** Checks one import row's status, currency, amounts and FX source; the first problem is reported. */
function parseImportRow(row: ImportRow, rowNum: number): RowError | ParsedImportRow {
  const status = (row.status || "PENDING").toUpperCase();
  if (!VALID_STATUSES.includes(status)) {
    return {
      error: `Row ${rowNum} (${row.containerNumber}): Invalid status "${row.status}". Must be one of: ${VALID_STATUSES.join(", ")}`,
    };
  }

  const currencyCode = (row.currencyCode || "USD").toUpperCase();
  if (!VALID_CURRENCIES.includes(currencyCode)) {
    return { error: `Row ${rowNum} (${row.containerNumber}): Invalid currency "${row.currencyCode}"` };
  }

  const ratePerKg = toMoney(row.ratePerKg).toNumber();
  const totalKg = toMoney(row.totalKg).toNumber();

  if (row.totalKg && parseMoneyInput(row.totalKg) === null) {
    return { error: `Row ${rowNum} (${row.containerNumber}): Invalid Total Kg value` };
  }
  if (row.ratePerKg && parseMoneyInput(row.ratePerKg) === null) {
    return { error: `Row ${rowNum} (${row.containerNumber}): Invalid Rate/Kg value` };
  }

  const fx = parseImportFx(row, rowNum, currencyCode);
  if ("error" in fx) return fx;
  const { fxSource, manualRate } = fx;
  return { status, currencyCode, ratePerKg, totalKg, fxSource, manualRate };
}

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
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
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
              const resolveManualRateRateConfirmed = () => manualRate !== null ? { rate: manualRate, confirmed: true } : undefined;
              fxRate = toMoney(
                (
                  await factoryDocumentRate(
                    db,
                    companyId,
                    currencyCode,
                    importDate,
                    resolveManualRateRateConfirmed()
                  )
                ).rate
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
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
