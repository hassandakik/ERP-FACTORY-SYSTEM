// Extracted from ./single.ts
import type { Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { db } from "../../../../db";
import { sqlArray } from "../../../../lib/sqlArray";
import { resolveStoredFxRate } from "../../../../services/factory/currencyConversion";
import { toMoney, MoneyDecimal } from "../../../../lib/money";
import type Decimal from "decimal.js";
import {
  factorySuppliers,
  factoryContainers,
  voucherEntries,
  factoryOffloadAdditionalCharges,
  vouchers,
  factorySupplierPayments,
  factorySupplierFxTransfers,
} from "@shared/schema";
import { eq, and, sql, inArray, isNull } from "drizzle-orm";
import { entryStoredUsdAmounts, voucherEntryCurrencyColumns } from "../../../../services/factory/voucherEntryCurrency";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { standingOffloadCharges } from "../../../../services/factory/post-offload-charge/standingCharges";

export async function loadSupplierBalanceInputs(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const supplierId = parseId(req.params.id);
  if (supplierId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(supplierId))
    return { done: true as const, value: res.status(400).json({ message: "Invalid supplier ID" }) };

  // Load the supplier + any children (for broker aggregation)
  const allSuppliers = await db.select().from(factorySuppliers).where(eq(factorySuppliers.companyId, companyId));
  const supplier = allSuppliers.find((s) => s.id === supplierId);
  if (!supplier) return { done: true as const, value: res.status(404).json({ message: "Supplier not found" }) };
  const children = allSuppliers.filter((s) => s.parentId === supplierId);
  const supplierIds = [supplierId, ...children.map((c) => c.id)];

  // Load all containers, payments, and FX transfers for the relevant supplier IDs
  const allContainers = await db.select().from(factoryContainers).where(eq(factoryContainers.companyId, companyId));

  const allPayments = await db
    .select()
    .from(factorySupplierPayments)
    .where(
      and(eq(factorySupplierPayments.companyId, companyId), inArray(factorySupplierPayments.supplierId, supplierIds))
    );

  const { voucherPaidBySupplier, balanceFxUnresolved } = await loadVoucherPayments(companyId, supplierIds);

  // Fetch FX transfers for this supplier (both as sender and receiver)
  const allFxTransfers = await db
    .select()
    .from(factorySupplierFxTransfers)
    .where(
      and(
        eq(factorySupplierFxTransfers.companyId, companyId),
        sql`(${factorySupplierFxTransfers.fromSupplierId} = ${supplierId} OR ${factorySupplierFxTransfers.toSupplierId} = ${supplierId})`
      )
    );

  // Post-offload charges explicitly assigned to this supplier (supplierId NOT NULL).
  // Charges posted to a ledger account have supplierId=null and must NOT appear on any supplier balance.
  const offloadAdditionalChargesForSupplier = await db
    .select({
      supplierId: factoryOffloadAdditionalCharges.supplierId,
      amount: factoryOffloadAdditionalCharges.amount,
      currencyCode: factoryOffloadAdditionalCharges.currencyCode,
      fxRateToUsd: factoryOffloadAdditionalCharges.fxRateToUsd,
      fxRateConfirmed: factoryOffloadAdditionalCharges.fxRateConfirmed,
    })
    .from(factoryOffloadAdditionalCharges)
    .where(
      and(
        standingOffloadCharges(companyId),
        sql`${factoryOffloadAdditionalCharges.supplierId} = ANY(${sqlArray(supplierIds)})`
      )
    );
  return {
    done: false as const,
    companyId,
    supplierId,
    supplier,
    allContainers,
    allPayments,
    voucherPaidBySupplier,
    balanceFxUnresolved,
    allFxTransfers,
    offloadAdditionalChargesForSupplier,
  };
}

async function loadVoucherPayments(companyId: number, supplierIds: number[]) {
  // Voucher-based payments (ERP vouchers that debit a factory supplier account).
  // Exclude FACTORY-PAY-* vouchers — those are auto-generated from factorySupplierPayments
  // and already counted in allPayments to avoid double-counting.
  const voucherPaidBySupplier: Record<number, Decimal> = {};
  // Tracks suppliers whose balance includes a component derived from an unresolved
  // non-USD exchange rate — declared here so both the voucher-payment loop below and
  // computeBalance's container/commission/charge loops can flag into the same set.
  const balanceFxUnresolved = new Set<number>();
  const voucherPaymentRows = await db
    .select({
      factorySupplierId: voucherEntries.factorySupplierId,
      ...voucherEntryCurrencyColumns,
      exchangeRate: vouchers.exchangeRate,
      optional: vouchers.optional,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        inArray(voucherEntries.factorySupplierId, supplierIds),
        // A voucher line belongs to its voucher's company; deleted and optional
        // vouchers never reach a balance (soft delete keeps the lines).
        eq(vouchers.companyId, companyId),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`${voucherEntries.debitAmount}::numeric > 0`,
        sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-PAY-%'`,
        // Financial supplier FX journals are already represented by the source
        // FX-transfer rows. Counting their supplier debit as a second payment
        // subtracts the same transfer twice from operational balances.
        sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-SFX-%'`,
        // Audited supplier reclassification and its compensating reversal
        // are balanced GL transfers, NOT payments. Counting only their
        // debit legs creates fake payments and corrupts broker pools.
        sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-PAYABLE-RECLASS-%'`,
        // Posted freight/FX repair journals are non-payment ledger corrections.
        sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-CORRECTION-%'`
      )
    );
  for (const row of voucherPaymentRows) {
    const sid = row.factorySupplierId;
    if (!sid) continue;
    if (row.optional) continue; // optional vouchers don't affect the balance
    const amt = toMoney(row.debitAmount);
    const curr = row.currency || "USD";
    // A normalized entry already holds its USD base; only a legacy
    // foreign-currency entry is converted from the voucher's rate.
    const stored = entryStoredUsdAmounts(row);
    let usdAmt: Decimal;
    if (stored) {
      usdAmt = stored.debit;
    } else {
      // vouchers.exchangeRate has no fxRateConfirmed column yet — legacy heuristic stopgap.
      const { fxRate: fx, looksSet } = resolveStoredFxRate(curr, row.exchangeRate);
      if (!looksSet) {
        balanceFxUnresolved.add(sid);
        continue; // exclude this voucher payment from the total rather than guess at 1
      }
      usdAmt = amt.times(fx);
    }
    voucherPaidBySupplier[sid] = (voucherPaidBySupplier[sid] ?? new MoneyDecimal(0)).plus(usdAmt);
  }
  return { voucherPaidBySupplier, balanceFxUnresolved };
}
