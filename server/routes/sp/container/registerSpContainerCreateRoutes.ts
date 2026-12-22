// Extracted from ./registerSpContainerImportValidateRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { and, eq, isNull, sql } from "drizzle-orm";
import { ledgerAccounts, spContainerLines, spContainers } from "@shared/schema";
import { getSpAccount, parseNum, requireSpCompany } from "../spHelpers";
import { parseMoneyInput, toMoney } from "../../../lib/money";
import { postFactoryPartyLineVoucherTx } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { sendVoucherCorrectionRefusal } from "../../../services/factory/factoryVoucherCorrection";
import { PostingValidationError } from "../../../services/accounting/centralPostingEngine";
import { storage } from "../../../storage";
import { FRESH_START_OTW_SOURCE_NAME } from "@shared/goldenCoastOtwSource";
import { isFreshStartOtwCompany, validateSpExcelImport } from "./spContainerRoutesValidateSpExcelImport";
import { validateRequest } from "../../../lib/validateRequest";
import { createSpContainerInput } from "../request-schemas/spContainerRequestSchemas";

export function registerSpContainerCreateRoutes(app: Express) {
  app.post(
    "/api/sp/containers",
    requireAuth,
    validateRequest(createSpContainerInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = await requireSpCompany(req, res);
        if (!companyId) return;

        const {
          importSource,
          supplierId,
          supplierName: requestedSupplierName,
          containerNumber,
          invoiceNumber,
          invoiceDate,
          invoiceTotalUsd,
          discountPct,
          freightEstimateUsd,
          surchargeUsd,
          fumigationUsd,
          documentChargesUsd,
          notes,
          lines,
          otwAccountId,
          otwClearingAccountId,
        } = req.body;

        const validateInvoice = () => {
          if (!invoiceNumber || !invoiceDate || (importSource !== "excel" && !requestedSupplierName)) {
            return {
              value: res.status(400).json({ message: "supplierName, invoiceNumber, invoiceDate are required" }),
            };
          }
          return null;
        };
        const validateInvoiceResult = validateInvoice();
        if (validateInvoiceResult) return validateInvoiceResult.value;
        const freshStartOtw = importSource === "excel" && (await isFreshStartOtwCompany(companyId));
        const resolveSupplierName = () => (freshStartOtw ? FRESH_START_OTW_SOURCE_NAME : requestedSupplierName);
        const supplierName = resolveSupplierName();

        if (importSource === "excel" && (otwAccountId || otwClearingAccountId)) {
          return res.status(400).json({
            message: "Excel imports must use the Supplier Payable company\u0027s configured Goods OTW accounts.",
          });
        }
        if (importSource === "excel") {
          const validation = await validateSpExcelImport(companyId, req.body, db, true, freshStartOtw);
          if (validation.errors.length)
            return res
              .status(400)
              .json({ code: "SP_EXCEL_IMPORT_INVALID", message: validation.errors.join("; "), ...validation });
        }

        const accounts = await resolveOtwAccounts(companyId, otwAccountId, otwClearingAccountId);
        if ("message" in accounts) return res.status(400).json({ message: accounts.message });
        const { otwAcct, otwClrAcct } = accounts;
        const totalUsd = (parseMoneyInput(invoiceTotalUsd) ?? toMoney(0)).toDecimalPlaces(2);

        const supplierIdNum = resolveSupplierId(freshStartOtw, supplierId);
        if (!(await validSupplier(companyId, supplierIdNum))) {
          return res.status(404).json({ message: "Supplier not found" });
        }

        const result = await db.transaction(async (tx) => {
          if (importSource === "excel") {
            await tx.execute(sql`SELECT pg_advisory_xact_lock(${companyId}, 20831016)`);
            const recheck = await validateSpExcelImport(companyId, req.body, tx, false, freshStartOtw);
            if (recheck.errors.length) {
              const error = new Error(recheck.errors.join("; ")) as Error & { code?: string };
              error.code = "SP_EXCEL_IMPORT_INVALID";
              throw error;
            }
          }
          const [container] = await tx
            .insert(spContainers)
            .values({
              companyId,
              supplierId: supplierIdNum,
              supplierName: supplierName,
              containerNumber: containerNumber || null,
              invoiceNumber,
              invoiceDate,
              invoiceTotalUsd: totalUsd.toFixed(2),
              discountPct: String(parseNum(discountPct)),
              freightEstimateUsd: String(parseNum(freightEstimateUsd)),
              surchargeUsd: String(parseNum(surchargeUsd)),
              fumigationUsd: String(parseNum(fumigationUsd)),
              documentChargesUsd: String(parseNum(documentChargesUsd)),
              notes: notes || null,
              status: "open",
            })
            .returning();

          // Insert lines
          if (lines && lines.length > 0) {
            await tx.insert(spContainerLines).values(
              lines.map((l: Record<string, unknown>) => ({
                containerId: container.id,
                companyId,
                articleCode: l.articleCode,
                description: l.description || null,
                qty: String(parseNum(l.qty)),
                unitRateUsd: String(parseNum(l.unitRateUsd)),
                stockItemId: l.stockItemId || null,
              }))
            );
          }

          // Voucher: Dr Goods OTW / Cr Goods OTW Clearing
          if (totalUsd.greaterThan(0)) {
            // Phase 22 (C): identity, Decimal, deterministic SP-OTW- number (read as
            // identity by the SP lists). The clearing line carries the supplier as
            // party, so it is posted by the party-line writer (see factoryVoucherPosting).
            const { voucherId } = await postFactoryPartyLineVoucherTx(tx, {
              companyId,
              voucherNumber: (generation) => `SP-OTW-${container.id}-${generation}`,
              voucherDate: invoiceDate,
              description: `Goods OTW: ${supplierName} — Invoice ${invoiceNumber}`,
              sourceModule: "SP",
              source: { sourceType: "sp-container-otw", sourceId: `${companyId}:${container.id}`, phase: "voucher" },
              lines: [
                {
                  ledgerAccountId: otwAcct.id,
                  debit: totalUsd,
                  narration: `Goods OTW — ${supplierName} inv ${invoiceNumber}`,
                },
                {
                  ledgerAccountId: otwClrAcct.id,
                  supplierId: supplierIdNum,
                  credit: totalUsd,
                  narration: `OTW Clearing — ${supplierName} inv ${invoiceNumber}`,
                },
              ],
            });
            const voucher = { id: voucherId };
            await tx
              .update(spContainers)
              .set({ goodsOtwVoucherId: voucher.id })
              .where(eq(spContainers.id, container.id));
          }

          return container;
        });

        res.json(result);
      } catch (error: unknown) {
        const handleConflict = () => {
          if ((error as { code?: string })?.code === "SP_EXCEL_IMPORT_INVALID") {
            return {
              value: res.status(409).json({ code: "SP_EXCEL_IMPORT_INVALID", message: getErrorMessage(error) }),
            };
          }
          if (sendVoucherCorrectionRefusal(res, error)) return { value: undefined };
          if (error instanceof PostingValidationError)
            return { value: res.status(400).json({ code: error.code, message: error.message }) };
          return null;
        };
        const handleConflictResult = handleConflict();
        if (handleConflictResult) return handleConflictResult.value;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function resolveSupplierId(freshStart: boolean, supplierId: unknown) {
  return freshStart ? null : supplierId ? parseInt(String(supplierId)) : null;
}
async function validSupplier(companyId: number, id: number | null) {
  if (id === null) return true;
  return Number.isSafeInteger(id) && id > 0 && Boolean(await storage.getSupplierById(id, companyId));
}
async function findAccount(companyId: number, id: string) {
  const [account] = await db
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.id, parseInt(id)),
        eq(ledgerAccounts.companyId, companyId),
        isNull(ledgerAccounts.deletedAt)
      )
    );

  return account;
}
async function resolveOtwAccounts(companyId: number, otwAccountId?: string, otwClearingAccountId?: string) {
  let otwAcct = await getSpAccount(companyId, "sp_goods_otw");
  let otwClrAcct = await getSpAccount(companyId, "sp_otw_clearing");
  if (!otwAcct || !otwClrAcct) {
    return { message: "Chart of accounts not set up. Run /api/sp/setup first." };
  }

  // Allow optional override accounts — validate they belong to this company
  if (otwAccountId) {
    const customOtw = await findAccount(companyId, otwAccountId);
    if (!customOtw) return { message: "Goods OTW account not found for this company" };
    otwAcct = customOtw;
  }
  if (otwClearingAccountId) {
    const customOtwClr = await findAccount(companyId, otwClearingAccountId);
    if (!customOtwClr) return { message: "OTW Clearing account not found for this company" };
    otwClrAcct = customOtwClr;
  }

  return { otwAcct, otwClrAcct };
}
