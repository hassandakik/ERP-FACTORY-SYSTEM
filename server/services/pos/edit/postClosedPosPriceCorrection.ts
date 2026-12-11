import { and, eq, sql } from "drizzle-orm";
import { companies, salesItems, voucherEntries, vouchers, ledgerAccounts, intercompanyPosConfigs } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { CLOSED_POS_PRICE_MODULE, CLOSED_POS_PRICE_SOURCE, ClosedPosPriceError, planClosedPosPriceCorrection, type ClosedPosRequestedLine } from "@shared/closedPosPriceCorrection";
import { companyClosedThroughTx, assertVoucherEditableTx, VoucherCorrectionError, VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD } from "../../accounting/voucherCorrection";
import { dateOnly, liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { posSaleLines } from "../saleAccountingLines";
import { classifyAccountType } from "../../accounting/account/accountClassification";
import { writeAuditEvent } from "../../audit";
import { canCorrectClosedPosPrice, readClosedPosPriceState } from "./closedPosPriceCorrectionState";
import type { UpdatePosSaleParams, PosSaleUpdateResponseBody } from "./posEditSaleTypes";

function refuse(message: string, code = "CLOSED_POS_PRICE_CORRECTION_REFUSED"): never {
  throw new VoucherCorrectionError(409, code, message);
}

/** This is not an in-place edit or a bypass. The closed original is row-locked,
 * the desired total is compared to the current corrected state, and only the
 * revenue/cash difference is posted in the open period. No inventory writes. */
export async function postClosedPosPriceCorrectionTx(tx: DbTransaction, params: UpdatePosSaleParams): Promise<{ status: number; body: PosSaleUpdateResponseBody }> {
  const { currentCompanyId: companyId, voucherId, body, userId, username, userRole } = params;
  if (!canCorrectClosedPosPrice(userRole)) throw new VoucherCorrectionError(403, "CLOSED_POS_CORRECTION_FORBIDDEN", "Only Admin, Owner or Developer can post a closed-period correction.");
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(74122,${companyId})`);
  const [company] = await tx.select({ type: companies.companyType, currency: companies.baseCurrency }).from(companies).where(eq(companies.id, companyId));
  if (company?.type !== "erp" || company.currency !== "USD") refuse("Only ordinary USD ERP sales are supported by this correction path.");
  const [original] = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId), eq(vouchers.id,voucherId))).for("update");
  if (!original || original.voucherType !== "Sales" || original.deletedAt || original.optional || original.currency !== "USD" || !original.locationId || voucherMutationBlockReason(original))
    refuse("This is not an eligible posted USD ERP sale.");
  // Keep every existing external, dispatch, Retail, FX and company guard.
  try {
    await assertVoucherEditableTx(tx,voucherId,{ companyId });
    refuse("The original is not closed. Refresh and use the normal edit workflow.");
  } catch (error) {
    if (!(error instanceof VoucherCorrectionError) || error.code !== VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD) throw error;
  }
  if (original.reversalOfVoucherId != null || await liveReversalOfTx(tx,companyId,voucherId) != null) refuse("A reversed sale cannot be corrected.");
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  const date = await companyBusinessDate(companyId,tx);
  if (!closedThrough || date <= closedThrough) refuse("No current open accounting date is available.");
  await tx.execute(sql`SELECT erp_assert_accounting_date_open(${companyId},${date}::date)`);
  if ((body.locationId != null && Number(body.locationId) !== original.locationId) ||
      (body.voucherDate != null && dateOnly(body.voucherDate) !== dateOnly(original.voucherDate)) ||
      (body.isCreditSale != null && Boolean(body.isCreditSale) !== Boolean(original.isCreditSale)))
    refuse("Changing the date, location or credit state requires a reviewed reversal and repost.");
  const requestCurrency = (body as {currency?: unknown}).currency;
  if (requestCurrency != null && requestCurrency !== "USD") refuse("Currency cannot be changed by a closed-period price correction.");

  const [config] = await tx.select({ enabled: intercompanyPosConfigs.enabled }).from(intercompanyPosConfigs).where(and(eq(intercompanyPosConfigs.sourceCompanyId,companyId),eq(intercompanyPosConfigs.enabled,true))).limit(1);
  const mirror = await tx.execute(sql`SELECT 1 FROM accounting_posting_requests WHERE company_id=${companyId} AND source_type='intercompany-pos-src' AND source_id LIKE ${String(voucherId)+":%"} LIMIT 1`);
  if (config?.enabled || mirror.rows.length) refuse("Intercompany POS requires a paired, reviewed correction.");

  const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId,voucherId));
  const debit = entries.filter(e => toMoney(e.baseDebitAmount ?? e.debitAmount).gt(0));
  const credit = entries.filter(e => toMoney(e.baseCreditAmount ?? e.creditAmount).gt(0));
  if (entries.length !== 2 || debit.length !== 1 || credit.length !== 1 || !credit[0].ledgerAccountId ||
      !toMoney(debit[0].baseDebitAmount ?? debit[0].debitAmount).eq(credit[0].baseCreditAmount ?? credit[0].creditAmount ?? 0) ||
      entries.some(e => (e.transactionCurrency ?? "USD") !== "USD" || e.employeeId || e.supplierId || e.fixedAssetId || e.factorySupplierId))
    refuse("Original sale does not have an unambiguous USD payment and revenue pair.");
  const payment = debit[0], revenue = credit[0];
  if (toMoney(payment.baseCreditAmount ?? payment.creditAmount).gt(0) || toMoney(revenue.baseDebitAmount ?? revenue.debitAmount).gt(0)) refuse("Original voucher contains mixed debit and credit lines.");
  const [revenueAccount] = await tx.select().from(ledgerAccounts).where(and(eq(ledgerAccounts.id,revenue.ledgerAccountId!),eq(ledgerAccounts.companyId,companyId)));
  if (!revenueAccount || classifyAccountType(revenueAccount.accountType,revenueAccount.subType) !== "income") refuse("Original revenue account is not a valid income account.");
  if ((!payment.ledgerAccountId && !payment.bankAccountId && !payment.customerId) ||
      (body.paymentAccountId != null && Number(body.paymentAccountId) !== (payment.bankAccountId ?? payment.ledgerAccountId ?? payment.customerId)) ||
      (body.paymentAccountType != null && (String(body.paymentAccountType)==="bank") !== Boolean(payment.bankAccountId)))
    refuse("Changing payment accounts requires a reviewed transfer.");

  const old = await tx.select().from(salesItems).where(eq(salesItems.voucherId,voucherId)).for("update");
  try {
    const state = await readClosedPosPriceState(tx,original,old);
    const plan = planClosedPosPriceCorrection(state,body.items as ClosedPosRequestedLine[]);
    const originalTotal = old.reduce((sum,row)=>sum.plus(row.totalSales),toMoney(0));
    if (!originalTotal.eq(toMoney(payment.baseDebitAmount ?? payment.debitAmount).toDecimalPlaces(2)))
      refuse("Original sale lines do not equal the original posted revenue.");
    const revision = body.closedPeriodCorrectionRevision;
    if (state.revision !== revision && plan.deltas.length)
      refuse("Another correction was posted. Refresh the sale before saving.", "STALE_DOCUMENT");
    if (!plan.deltas.length) return { status: 200, body: { voucher: original, closedPeriodCorrection: true, correctionDate: date, correctionAmount: "0.00", grandTotal: state.total, message: "The requested prices are already recorded; no duplicate correction was posted." } };
    const posted = await postErpVoucherTx(tx,{
      companyId, voucherType:"Sales", voucherDate:date, effectiveDate:date,
      description:"Closed-period price correction for "+original.voucherNumber,
      locationId:original.locationId, currency:"USD", sourceModule:CLOSED_POS_PRICE_MODULE,
      lines:posSaleLines({
        grandTotal:plan.delta,
        payment:{ ledgerAccountId:payment.ledgerAccountId, bankAccountId:payment.bankAccountId, customerId:payment.customerId },
        paymentNarration:"Price correction for "+original.voucherNumber,
        revenue:{ target:{ledgerAccountId:revenue.ledgerAccountId}, narration:"Price correction for "+original.voucherNumber },
        currency:"USD",
      }),
      source:{type:CLOSED_POS_PRICE_SOURCE,id:voucherId,revision:state.revision},
      actor:{userId,username,reason:"Closed-period POS price correction"},
      metadata:{isCreditSale:Boolean(original.isCreditSale)},
    });
    if (posted.replayed) refuse("Correction request already exists; reload the sale.");
    // These signed, zero-quantity rows are current-day sales adjustments.
    // All existing sales-item reports sum revenue minus cost; historical stock
    // replay sees zero quantity and zero relief. The original line is untouched.
    await tx.insert(salesItems).values(plan.deltas.map(row=>({
      voucherId:posted.voucher.id, stockItemId:row.stockItemId,
      quantity:"0.000", sellingPrice:row.sellingPrice, costPrice:"0.000000",
      totalSales:row.delta,totalCost:"0.00",profit:row.delta,valueMoved:"0.00",
    })));
    await writeAuditEvent({ companyId,userId,username,action:"adjust",tableName:"vouchers",
      recordId:original.id,recordIdentifier:original.voucherNumber,
      reason:"Closed-period POS price correction; original unchanged",
      changes:{items:{old:state.lines,new:plan.deltas},correction:{new:{voucherId:posted.voucher.id,date,amount:plan.delta,revision:state.revision}}}
    },tx);
    return {status:200,body:{voucher:posted.voucher,closedPeriodCorrection:true,correctionDate:date,correctionAmount:plan.delta,originalVoucherId:original.id,originalVoucherNumber:original.voucherNumber,grandTotal:plan.total,message:"Price difference posted on "+date+". Original receipt and inventory are unchanged."}};
  } catch(error) {
    if (error instanceof ClosedPosPriceError) refuse(error.message);
    throw error;
  }
}
