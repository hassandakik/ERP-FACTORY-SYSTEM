// Extracted from ./registerRawStockAdjustmentDeleteRoute.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { createAdjustmentInput } from "./rawStockWriteRouteSchemas";
import { getLockedSupplierRate } from "../../../services/factory/rawStockLockedRate";
import { getOrCreateLedgerAccount, writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
import { factoryRawMaterialAdjustments, factorySuppliers } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import type Decimal from "decimal.js";
import { moneyString, parseMoneyInput, toMoney } from "../../../lib/money";
import { postFactoryVoucherTx } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { factoryDocumentRate, FactoryFxRateRequiredError } from "../../../services/factory/factoryDocumentFxRate";
import { ZERO } from "./registerRawStockAdjustmentReadRoutes";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerRawStockAdjustmentCreateRoute(app: Express) {
  // POST create a new adjustment (ADD or REMOVE), or create a new standalone manual material
  app.post(
    "/api/factory/raw-stock/adjustment",
    requireAuth,
    validateRequest(createAdjustmentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { type, kg, costPerKg, currencyCode, supplierId, materialLabel, notes, reference, date, createVoucher } =
          req.body;
        if (!type || !["ADD", "REMOVE"].includes(type))
          return res.status(400).json({ message: "type must be ADD or REMOVE" });
        // A non-numeric kg used to pass this check (NaN <= 0 is false) and was stored as NaN.
        const kgInput = kg ? parseMoneyInput(kg) : null;
        if (kgInput === null || kgInput.lte(0)) return res.status(400).json({ message: "kg must be > 0" });
        if (!date) return res.status(400).json({ message: "date is required" });

        const kgExact = kgInput;
        const ccy = currencyCode || "USD";
        const resolvedSupplierId = supplierId ? Number(supplierId) : null;

        const costExact = await adjustmentCost(companyId, type, resolvedSupplierId, costPerKg);
        if (costExact === null) {
          return res.status(400).json({
            message:
              "This supplier has no established raw-material rate yet. Use a container offload or the opening-balance workflow to record the first receipt.",
          });
        }
        const totalAmount = kgExact.times(costExact);
        // Plain numbers for stored text and descriptions, as before.
        const kgNum = kgExact.toNumber();
        const costNum = costExact.toNumber();

        // Pre-fetch ledger account IDs before transaction (getOrCreateLedgerAccount must run outside tx)
        const rawMaterialAcctId = await adjustmentLedger(companyId, createVoucher, resolvedSupplierId, type, costExact);

        // Wave 17 (D): the purchase voucher of a non-USD adjustment is posted at the
        // confirmed factory rate on or before its date, or refused (409). It used
        // to take a fetched rate, or 1 when the fetch failed, and then the legacy
        // shape (native amount in the USD columns).
        let fxRate = "1";
        const postRawMaterial = async () => {
          if (rawMaterialAcctId && totalAmount.gt(0) && ccy !== "USD") {
            try {
              fxRate = (await factoryDocumentRate(db, companyId, ccy, String(date).slice(0, 10))).rate;
            } catch (rateError) {
              if (rateError instanceof FactoryFxRateRequiredError)
                return { value: res.status(409).json(rateError.body) };
              throw rateError;
            }
          }
          return null;
        };
        const postRawMaterialResult = await postRawMaterial();
        if (postRawMaterialResult) return postRawMaterialResult.value;

        let inserted: typeof factoryRawMaterialAdjustments.$inferSelect | undefined;
        await db.transaction(async (tx) => {
          [inserted] = await tx
            .insert(factoryRawMaterialAdjustments)
            .values({
              companyId,
              date,
              type,
              kg: String(kgNum),
              costPerKg: costNum > 0 ? String(costNum) : "0",
              currencyCode: ccy,
              supplierId: resolvedSupplierId,
              materialLabel: materialLabel || null,
              notes: notes || null,
              reference: reference || null,
            })
            .returning();

          // Accounting voucher: Dr Raw Material Stock / Cr Supplier Account
          if (createVoucher && resolvedSupplierId && rawMaterialAcctId && totalAmount.gt(0)) {
            // Look up supplier name for description
            const [sup] = await tx
              .select({ name: factorySuppliers.name })
              .from(factorySuppliers)
              .where(and(eq(factorySuppliers.id, resolvedSupplierId), eq(factorySuppliers.companyId, companyId)))
              .limit(1);
            const supplierName = sup?.name || `Supplier #${resolvedSupplierId}`;

            // Phase 22 (C): through the engine with the adjustment's posting
            // identity; the FACTORY-MANUAL-{adjustment}- number keeps its prefix with
            // the posting generation (was Date.now()). Both legs normalized at the
            // purchase's rate (wave 6): Dr Raw Material Stock / Cr Supplier.
            const adjustmentId = inserted.id;
            await postFactoryVoucherTx(tx, {
              companyId,
              voucherNumber: (generation) => `FACTORY-MANUAL-${adjustmentId}-${generation}`,
              voucherDate: date,
              description: `Manual raw material purchase: ${kgNum} kg @ ${costNum}/${ccy} — ${supplierName}`,
              currency: ccy,
              fxRateToUsd: fxRate,
              source: { sourceType: "factory-raw-material-purchase", sourceId: adjustmentId, phase: "voucher" },
              lines: [
                {
                  ledgerAccountId: rawMaterialAcctId,
                  debit: moneyString(totalAmount),
                  narration: `Raw material stock — ${kgNum} kg from ${supplierName}`,
                },
                {
                  factorySupplierId: resolvedSupplierId,
                  credit: moneyString(totalAmount),
                  narration: `Payable to ${supplierName} for raw material`,
                },
              ],
            });

            await writeDaybookEntry(tx, {
              companyId,
              txDate: date,
              txType: "OFFLOAD_RAW_STOCK",
              referenceId: inserted.id,
              referenceTable: "factory_raw_stock",
              description: `Manual purchase: ${kgNum} kg @ ${costNum} ${ccy} from ${supplierName}`,
              currencyCode: ccy,
              amountCurrency: totalAmount.toNumber(),
              fxRateToUsd: toMoney(fxRate).toNumber(),
            });
          }
        });

        res.json(inserted);
      } catch (error: unknown) {
        logger.error("Error creating raw stock adjustment:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}

async function adjustmentCost(companyId: number, type: string, resolvedSupplierId: number | null, costPerKg: unknown) {
  // ADD is a quantity-only adjustment for a REAL supplier — it must NEVER
  // establish or shift the supplier's locked raw-material rate. Any client-
  // supplied costPerKg is ignored; the existing locked rate is used instead.
  // If no rate has ever been established for this supplier, reject and direct
  // to the real receipt paths (container offload / opening balance) that are
  // authorized to set it. A supplier-less (MANUAL) adjustment isn't tied to a
  // locked rate, so the client-supplied cost is still accepted there.
  // A cost that does not parse is treated as no cost, as NaN > 0 was.
  let costExact: Decimal = (costPerKg ? parseMoneyInput(costPerKg) : null) ?? ZERO;
  if (type === "ADD" && resolvedSupplierId) {
    const lockedRate = toMoney(await getLockedSupplierRate(db, companyId, resolvedSupplierId));
    if (lockedRate.lte(0)) return null;
    costExact = lockedRate;
  }
  return costExact;
}

async function adjustmentLedger(
  companyId: number,
  createVoucher: unknown,
  resolvedSupplierId: number | null,
  type: string,
  costExact: Decimal
) {
  let rawMaterialAcctId: number | null = null;
  if (createVoucher && resolvedSupplierId && type === "ADD" && costExact.gt(0)) {
    rawMaterialAcctId = await getOrCreateLedgerAccount(
      companyId,
      "FACTORY_RAW_MATERIAL_STOCK",
      "Factory Raw Material Stock",
      "ASSET"
    );
  }
  return rawMaterialAcctId;
}
