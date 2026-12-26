/**
 * Phase 4 — financially post a CLOSED physical Factory dispatch.
 *
 * No invoice number, stock movement, new customer balance cache row or ERP
 * supplier import here. Receivables are carried by vouchers; the existing
 * customer statement/Net Position project the voucher once (not a cache copy).
 *
 * Goods: Dr customer receivable / Cr FACTORY_DISPATCH_CLEARING.
 * Billable charges: Dr customer receivable / Cr chosen income account.
 * Discounts: Dr chosen contra account / Cr customer receivable.
 * Internal expenses: Dr chosen expense/asset / Cr chosen offset payable/bank.
 *
 * Phase 8 must clear FACTORY_DISPATCH_CLEARING to sales when ONE consolidated
 * invoice is finalized, not debit receivables again.
 */
import { sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import type { DbTransaction } from "../../db";
import { sumMoney } from "../../lib/money";
import { customerLedgerAccountTx } from "../accounting/perpetualInventory/customerLedgerAccount";
import { ledgerAccountByCodeTx } from "../accounting/perpetualInventory/linkedJournal";
import { postFactoryVoucherTx, type FactoryVoucherLine } from "./factory-voucher-posting/factoryVoucherPosting";
import { loadDispatchTripFinancialSource } from "./dispatchTripFinancialSource";
import { buildTripChargePreview, tripChargeFingerprint } from "../../routes/factory/customer-orders/loadingDispatchFinancialChargeModel";
import { assertChargeAccounts, assertHardenedFinancialSchemaTx, keyOf, lockTripOrder, money, numberId, readCharges, readFinancial, refuse, requireDate, rows, writeAudit, type DispatchPostingRequest, type DispatchPostingResult, type DispatchPostingScope } from "./assertHardenedFinancialSchemaTx";
import { defined } from "@shared/defined";
export { TripFinancialPostingError } from "./assertHardenedFinancialSchemaTx";
export type { DispatchPostingRequest, DispatchPostingResult, DispatchPostingScope } from "./assertHardenedFinancialSchemaTx";
export { reverseDispatchTripFinancialTx } from "./dispatchTripFinancialPostingReversal";
/** One atomic finalization; caller creates a real database transaction. */
export async function postDispatchTripFinancialTx(
  tx: DbTransaction, scope: DispatchPostingScope, req: DispatchPostingRequest
): Promise<DispatchPostingResult> {
  requireDate(req.postingDate);
  await assertHardenedFinancialSchemaTx(tx);
  await lockTripOrder(tx, scope);
  const financial = await readFinancial(tx, scope);
  if (financial?.status === "POSTED") {
    return replayPostedTrip(tx, scope, req, financial);
  }
  const matchesFinancialDraftReversedIncludes = () => financial && !["DRAFT", "REVERSED"].includes(financial.status);
  if (matchesFinancialDraftReversedIncludes()) {
    refuse("TRIP_ALREADY_CONSOLIDATED", "This trip is part of a finalized invoice and cannot be posted again");
  }
  const matchesFinancialCurrencyUsd = () => financial && financial.currency !== "USD";
  if (matchesFinancialCurrencyUsd()) {
    refuse("TRIP_CURRENCY_UNSUPPORTED", "Only USD trip financial finalization is enabled");
  }
  const source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
  if (source.sourceFingerprint !== req.sourceFingerprint) {
    refuse("TRIP_SOURCE_CHANGED", "Signed barcodes or prices have changed. Refresh the financial preview.");
  }
  const unpricedBales = source.bales.filter((bale) => !money(bale.lineTotal).gt(0));
  if (unpricedBales.length > 0) {
    const references = unpricedBales.slice(0, 8).map((bale) => bale.baleReference).join(", ");
    const resolveUnpricedBales = () => unpricedBales.length > 8 ? ", …" : "";
    refuse("TRIP_PRICE_UNRESOLVED",
      `${unpricedBales.length} bale(s) have no price: ${references}${resolveUnpricedBales()}. Set a positive selling price and refresh the preview, or apply an agreed price.`);
  }
  const revision = (financial?.postingRevision ?? 0) + 1;
  const charges = financial ? await readCharges(tx, financial.id, revision, scope) : [];
  if (tripChargeFingerprint(charges) !== req.chargeFingerprint) {
    refuse("TRIP_CHARGES_CHANGED", "Charge draft changed. Refresh the financial preview.");
  }
  await assertChargeAccounts(tx, scope.companyId, charges);
  const totals = buildTripChargePreview(source.goodsSubtotal, charges);
  // Prevent ordinary invoicing from having already applied order charges to
  // the same receipt and prevent a second financial workflow from mixing in.
  const [alreadyInvoiced] = await rows(tx, sql`
    SELECT id FROM customer_orders WHERE id = ${scope.orderId}
      AND company_id = ${scope.companyId} AND invoice_number IS NOT NULL LIMIT 1
  `);
  if (alreadyInvoiced) refuse("TRIP_ORDER_ALREADY_INVOICED", "This loading already owns an invoice number");
  await applyReviewedSellingPrices(tx, scope, source);

  let financialId = financial?.id ?? 0;
  if (!financial) {
    const [inserted] = await rows(tx, sql`
      INSERT INTO factory_dispatch_trip_financials
        (company_id, order_id, dispatch_id, status, currency)
      VALUES (${scope.companyId}, ${scope.orderId}, ${scope.dispatchId}, 'DRAFT', 'USD')
      RETURNING id
    `);
    financialId = numberId(inserted.id);
  }
  // Freeze source membership first, before any financial effects.
  for (const bale of source.bales) {
    await tx.execute(sql`
      INSERT INTO factory_dispatch_trip_financial_bales (
        financial_id,company_id,order_id,dispatch_id,closure_history_id,
        snapshot_revision,source_scan_id,bale_id,bale_reference,article_code,product_name,
        weight_kg,price_source,pricing_mode,unit_price,line_total
      ) VALUES (
        ${financialId},${scope.companyId},${scope.orderId},${scope.dispatchId},
        ${source.closureHistoryId}::bigint,${revision},${bale.scanId}::bigint,${bale.baleId},
        ${bale.baleReference},${bale.articleCode},${bale.productName},
        ${bale.weightKg},${bale.priceSource},${bale.pricingMode},${bale.unitPrice},${bale.lineTotal}
      )
    `);
  }

  const customerLedgerId = await customerLedgerAccountTx(tx, scope.companyId, source.customerId);
  const clearingId = await ledgerAccountByCodeTx(
    tx, scope.companyId, "FACTORY_DISPATCH_CLEARING", "Factory Dispatch Clearing", "Liability"
  );
  const [clearing] = await rows(tx, sql`
    SELECT account_type AS "accountType",active,is_hidden AS "hidden",deleted_at AS "deletedAt"
      FROM ledger_accounts WHERE id=${clearingId} AND company_id=${scope.companyId}
  `);
  applyClearing(clearing);
  const buildInvoiceLines = () => {const customerTotal = money(totals.customerTotal);
  const goods = money(source.goodsSubtotal);
  const positive = (v: Decimal) => v.gt(0);
  const invoiceLines: FactoryVoucherLine[] = [];
  if (positive(customerTotal)) invoiceLines.push({
    ledgerAccountId: customerLedgerId, customerId: source.customerId,
    debit: customerTotal, narration: `Truck ${scope.dispatchId} customer receivable`,
  });
  if (positive(goods)) invoiceLines.push({
    ledgerAccountId: clearingId, credit: goods, narration: "Pending consolidated Factory goods sale",
  });
  for (const charge of charges) {
    const amount = money(charge.amount);
    if (charge.kind === "BILLABLE") invoiceLines.push({
      ledgerAccountId: charge.ledgerAccountId, credit: amount, narration: charge.name,
    });
    if (charge.kind === "DISCOUNT") invoiceLines.push({
      ledgerAccountId: charge.ledgerAccountId, debit: amount, narration: charge.name,
    });
  }
  const voucherDebits = sumMoney(invoiceLines.map(line => line.debit ?? 0));
  const voucherCredits = sumMoney(invoiceLines.map(line => line.credit ?? 0));
  if (!voucherDebits.eq(voucherCredits)) {
    refuse("TRIP_JOURNAL_UNBALANCED", "Customer receivable and trip charge journal does not balance");
  }
return invoiceLines;};
const invoiceLines = buildInvoiceLines();
  const voucherIds: number[] = [];
  let salesVoucherId: number | null = null;
  if (invoiceLines.length > 0) {
    const r = await postFactoryVoucherTx(tx, {
      companyId: scope.companyId,
      voucherNumber: `FDTR-${scope.companyId}-${scope.dispatchId}-${revision}`,
      voucherDate: req.postingDate,
      description: `Factory dispatch trip ${scope.dispatchId}, pending consolidated invoice`,
      sourceModule: "FACTORY",
      source: { sourceType: "factory-dispatch-trip", sourceId: `${financialId}:${revision}`, phase: "receivable" },
      lines: invoiceLines, actor: { userId: scope.userId, username: scope.username },
    });
    salesVoucherId = r.voucher.id;
    voucherIds.push(salesVoucherId);
  }
  for (const charge of charges.filter(c => c.kind === "INTERNAL")) {
    const amount = money(charge.amount);
    const r = await postFactoryVoucherTx(tx, {
      companyId: scope.companyId,
      voucherNumber: `FDTE-${scope.companyId}-${scope.dispatchId}-${revision}-${charge.id}`,
      voucherDate: req.postingDate,
      description: `Factory dispatch trip ${scope.dispatchId} internal expense: ${charge.name}`,
      sourceModule: "FACTORY",
      source: { sourceType: "factory-dispatch-trip-internal", sourceId: `${financialId}:${revision}:${charge.id}`, phase: "expense" },
      lines: [
        { ledgerAccountId: charge.ledgerAccountId, debit: amount, narration: charge.name },
        { ledgerAccountId: defined(charge.offsetLedgerAccountId, "internal charge offset account"), credit: amount, narration: charge.name },
      ], actor: { userId: scope.userId, username: scope.username },
    });
    voucherIds.push(r.voucher.id);
    await tx.execute(sql`
      UPDATE factory_dispatch_trip_charges SET locked_at = NOW(), posted_voucher_id = ${r.voucher.id}
       WHERE id = ${charge.id} AND financial_id = ${financialId} AND locked_at IS NULL
    `);
  }
  if (salesVoucherId !== null) {
    await tx.execute(sql`
      UPDATE factory_dispatch_trip_charges SET locked_at = NOW(), posted_voucher_id = ${salesVoucherId}
       WHERE financial_id = ${financialId} AND revision = ${revision}
         AND kind IN ('BILLABLE', 'DISCOUNT') AND locked_at IS NULL
    `);
  }
  await tx.execute(sql`
    UPDATE factory_dispatch_trip_financials
       SET status='POSTED', snapshot_revision=${revision}, posting_revision=${revision},
           closure_history_id=${source.closureHistoryId}::bigint, manifest_fingerprint=${source.manifestFingerprint},
           source_fingerprint=${source.sourceFingerprint}, valuation_date=${req.postingDate}::date, fx_rate=1,
           goods_subtotal=${totals.goodsSubtotal}, billable_charges_total=${totals.billableChargesTotal},
           discount_total=${totals.discountTotal}, customer_total=${totals.customerTotal},
           posted_at=NOW(), posted_by_user_id=${scope.userId}, updated_at=NOW()
     WHERE id=${financialId} AND company_id=${scope.companyId} AND order_id=${scope.orderId}
       AND dispatch_id=${scope.dispatchId} AND status IN ('DRAFT','REVERSED')
  `);
  await tx.execute(sql`
    INSERT INTO factory_dispatch_trip_postings
      (financial_id,company_id,order_id,dispatch_id,posting_revision,kind,idempotency_key,
       source_fingerprint,amount,voucher_ids,posted_by_user_id)
    VALUES (${financialId},${scope.companyId},${scope.orderId},${scope.dispatchId},${revision},
            'POST',${keyOf(scope.companyId,scope.dispatchId,revision,"post")},
            ${source.sourceFingerprint},${totals.customerTotal},${JSON.stringify(voucherIds)}::jsonb,${scope.userId})
  `);
  await writeAudit(tx, scope, financialId, "TRIP_FINANCIALLY_POSTED", {
    revision, closureHistoryId: source.closureHistoryId, sourceFingerprint: source.sourceFingerprint,
    chargeFingerprint: req.chargeFingerprint, voucherIds, totals,
  });
  return { financialId, status: "POSTED", revision, ...totals, voucherIds, replayed: false };
}


async function applyReviewedSellingPrices(tx:DbTransaction,scope:DispatchPostingScope,source:Awaited<ReturnType<typeof loadDispatchTripFinancialSource>>) {
  if (source.sellingPriceBaleIds?.length) {
    const { repriceOrderTx } = await import("../../routes/factory/customer-orders/order-pricing/repriceOrderTx");
    const missing = new Set(source.sellingPriceBaleIds);
    const reviewed = new Map(source.bales.filter((b) => missing.has(b.baleId))
      .map((b) => [b.baleId, money(b.lineTotal)] as const));
    const result = await repriceOrderTx(tx, scope.companyId, scope.orderId, () => null, (_order, editable) =>
      Promise.resolve(editable.flatMap((row) => {
        const price = reviewed.get(row.baleId);
        return price && Number(row.priceUsed) === 0 ? [{ baleRowId: row.id, price }] : [];
      }))
    );
    if (result.repriced !== reviewed.size) {
      refuse("TRIP_SOURCE_CHANGED", "Loading prices changed or are locked. Refresh the financial preview.");
    }
  }
}

async function replayPostedTrip(
  tx: DbTransaction,
  scope: DispatchPostingScope,
  req: DispatchPostingRequest,
  financial: NonNullable<Awaited<ReturnType<typeof readFinancial>>>
): Promise<DispatchPostingResult> {
    const [record] = await rows(tx, sql`
      SELECT voucher_ids AS "voucherIds", source_fingerprint AS "sourceFingerprint"
        FROM factory_dispatch_trip_postings
       WHERE financial_id = ${financial.id} AND kind = 'POST'
         AND posting_revision = ${financial.postingRevision} LIMIT 1
    `);
    if (!record || !Array.isArray(record.voucherIds)) {
      return refuse("TRIP_POSTING_INCOMPLETE", "The original financial posting evidence is missing; accounting review required");
    }
    if (req.sourceFingerprint !== financial.sourceFingerprint ||
        req.sourceFingerprint !== String(record.sourceFingerprint)) {
      refuse("TRIP_ALREADY_POSTED_DIFFERENT_SOURCE",
        "The trip has already been posted from another signed source revision");
    }
    const postedCharges = await readCharges(tx, financial.id, financial.postingRevision, scope);
    const totals = buildTripChargePreview(financial.goodsSubtotal, postedCharges);
    return {
      financialId: financial.id, status: "POSTED", revision: financial.postingRevision,
      goodsSubtotal: financial.goodsSubtotal, billableChargesTotal: financial.billableChargesTotal,
      discountTotal: financial.discountTotal, customerTotal: financial.customerTotal,
      internalExpenseTotal: totals.internalExpenseTotal,
      voucherIds: record.voucherIds.map(numberId),
      replayed: true,
    };
}

function applyClearing(clearing: Record<string, unknown>){
if (!clearing || !clearing.active || clearing.hidden || clearing.deletedAt ||
      !/liability|clearing/i.test(String(clearing.accountType))) {
    refuse("TRIP_CLEARING_ACCOUNT_INVALID",
      "Factory Dispatch Clearing must be an active company-owned liability/clearing account");
  }
}
