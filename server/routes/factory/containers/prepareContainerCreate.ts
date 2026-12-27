// Extracted from ./create.ts
import type { Request, Response } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { getOrCreateLedgerAccount } from "../../../services/factory/helpers/factoryRecordHelpers";
import { factoryDocumentRate } from "../../../services/factory/factoryDocumentFxRate";
import { factorySuppliers, insertFactoryContainerSchema } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import {
  CONTAINER_MANUAL_FX_INVALID,
  parseContainerManualFxRate,
} from "../../../services/factory/containerManualFxRate";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export async function prepareContainerCreate(
  _uid: string | undefined,
  _cid: number | undefined,
  req: Request,
  res: Response
) {
  logger.info("factory container create started", {
    module: "factoryContainers",
    action: "create",
    userId: _uid,
    companyId: _cid,
  });
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const parsed = insertFactoryContainerSchema.parse({ ...req.body, companyId });
  const currencyCode = parsed.currencyCode || "USD";
  const today = getClientDate(req);
  const importDate = parsed.arrivalDate || today;

  // An explicitly supplied manual rate confirms THIS container's own historical
  // USD valuation. Do not require (or silently write) a company-wide dated rate.
  // Auto mode continues to require a recorded rate on/before the document date.
  const manualRate =
    parsed.fxRateSource === "manual" ? parseContainerManualFxRate(req.body?.fxRateToUsd, currencyCode) : null;
  if (parsed.fxRateSource === "manual" && !manualRate) {
    return { done: true as const, value: res.status(400).json({ message: CONTAINER_MANUAL_FX_INVALID }) };
  }
  const fxRate = manualRate
    ? manualRate.toFixed()
    : (await factoryDocumentRate(db, companyId, currencyCode, importDate)).rate;
  const fxRateSource = parsed.fxRateSource === "manual" ? "manual" : "auto";

  const ratePerKg = toMoney(parsed.ratePerKg);
  const ratePerKgUsd = currencyCode === "USD" ? ratePerKg : ratePerKg.times(toMoney(fxRate));

  const values = {
    ...parsed,
    currencyCode,
    fxRateToUsd: fxRate,
    fxRateToUsdImport: fxRate,
    fxRateSource,
    fxRateDateImport: importDate,
    ratePerKgUsd: ratePerKgUsd.toFixed(),
    // An explicitly provided manual rate is confirmed at document scope.
    // Auto rates still come from the confirmed dated rate table.
    fxRateConfirmed: true,
  };

  // Auto-set commissionSupplierId to broker (parentId) if supplier has one and not already set
  if (parsed.supplierId && parsed.commissionSupplierId === undefined) {
    const [sup] = await db
      .select({ parentId: factorySuppliers.parentId })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.id, parsed.supplierId), eq(factorySuppliers.companyId, companyId)));
    const applySupParentId = () => {
      if (sup?.parentId) values.commissionSupplierId = sup.parentId;
    };
    applySupParentId();
  }

  // Guard: verify the commission supplier actually exists in factory_suppliers.
  // The FK factory_containers_commission_supplier_id_fkey enforces referential integrity,
  // so an orphaned/stale commissionSupplierId (e.g. a supplier deleted after the form
  // was opened, or a parentId pointing to a non-existent broker row) would cause a
  // hard FK-violation INSERT failure. Null it out gracefully instead.
  if (values.commissionSupplierId) {
    const [commSupExists] = await db
      .select({ id: factorySuppliers.id })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.id, values.commissionSupplierId), eq(factorySuppliers.companyId, companyId)));
    const applyCommSupExists = () => {
      if (!commSupExists) {
        logger.warn("commissionSupplierId not found in factory_suppliers — clearing to avoid FK violation", {
          module: "factoryContainers",
          action: "create",
          commissionSupplierId: values.commissionSupplierId,
        });
        values.commissionSupplierId = null;
        values.commissionAccountId = null;
      }
    };
    applyCommSupExists();
  }

  // Auto-create commission ledger account for the broker if commission amount > 0
  const commissionAmt = toMoney(values.commissionAmount);

  await prepareCommission(companyId);
  const failure = await prepareFreight(companyId, values, res);
  if (failure) return failure;
  return { done: false as const, companyId, today, values };

  async function prepareCommission(companyId: number) {
    if (commissionAmt.gt(0) && values.commissionSupplierId) {
      const [broker] = await db
        .select({ id: factorySuppliers.id, name: factorySuppliers.name })
        .from(factorySuppliers)
        .where(and(eq(factorySuppliers.id, values.commissionSupplierId), eq(factorySuppliers.companyId, companyId)));
      if (broker) {
        const safeCode = `COMM_SUP_${broker.id}`;
        values.commissionAccountId = await getOrCreateLedgerAccount(
          companyId,
          safeCode,
          `Commission Payable - ${broker.name}`,
          "LIABILITY"
        );
      }
    }

    // Resolve commission FX independently — the commission may be in a different
    // currency than both USD and the container (e.g. AUD container, EUR commission).
    // Using the container fxRateToUsd for that case gives a wrong commissionTotalUsd.
    const commFxCcy = (values.commissionCurrencyCode || currencyCode || "USD").toUpperCase();
    const containerCcyUpper = (currencyCode || "USD").toUpperCase();
    if (commissionAmt.greaterThan(0)) {
      let commFxResolved: ReturnType<typeof toMoney>;
      if (commFxCcy === "USD") {
        commFxResolved = toMoney(1);
      } else if (commFxCcy === containerCcyUpper) {
        // Same currency as container — container FX is correct
        commFxResolved = toMoney(fxRate);
      } else {
        // Different non-USD currency: the recorded rate on or before the date, or 409.
        commFxResolved = toMoney((await factoryDocumentRate(db, companyId, commFxCcy, importDate)).rate);
      }
      values.commissionFxRateToUsd = commFxResolved.toFixed();
      values.commissionFxRateConfirmed = true;
      values.commissionFxRateDate = importDate;
    } else {
      values.commissionFxRateToUsd = null;
      values.commissionFxRateConfirmed = false;
      values.commissionFxRateDate = null;
    }
  }
}
async function prepareFreight(
  companyId: number,
  values: ReturnType<typeof insertFactoryContainerSchema.parse>,
  res: Response
) {
  // Auto-create freight ledger account if freight > 0 and no account selected
  if (!values.freightAccountId && toMoney(values.freight).greaterThan(0)) {
    values.freightAccountId = await getOrCreateLedgerAccount(companyId, "FREIGHT", "Freight");
  }

  // Canonicalize freight payer fields on create.
  // Rule A — No freight (amount <= 0): clear both payer fields unconditionally.
  // Rule B — Own Account: require freightOwnAccountId, clear supplier link.
  // Rule C — By Supplier: require the explicitly selected freight supplier, never infer goods supplier.
  const freightPaidByOnCreate = values.freightPaidBy || "supplier";
  if (toMoney(values.freight).lessThanOrEqualTo(0)) {
    // Rule A: no freight → clear both
    values.freightSupplierId = null;
    values.freightOwnAccountId = null;
  } else if (freightPaidByOnCreate === "own") {
    // Rule B: own-account
    if (!values.freightOwnAccountId) {
      return {
        done: true as const,
        value: res.status(400).json({ message: "freightOwnAccountId is required when freightPaidBy is 'own'" }),
      };
    }
    values.freightSupplierId = null;
  } else {
    // Rule C: supplier-paid (default)
    if (!values.freightSupplierId) {
      return {
        done: true as const,
        value: res.status(400).json({ message: "Select the freight supplier before saving supplier-paid freight." }),
      };
    }
    const [freightPayee] = await db
      .select({ id: factorySuppliers.id })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.id, values.freightSupplierId), eq(factorySuppliers.companyId, companyId)))
      .limit(1);
    if (!freightPayee) {
      return {
        done: true as const,
        value: res.status(400).json({ message: "The selected freight supplier must belong to this company." }),
      };
    }
    values.freightOwnAccountId = null;
  }
}
