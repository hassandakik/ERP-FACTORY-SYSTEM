import { and, eq, sql } from "drizzle-orm";
import { companies, salesItems, vouchers, ledgerAccounts, intercompanyPosConfigs } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { ClosedPosPriceError } from "@shared/closedPosPriceCorrection";
import { planClosedSaleCorrection, type DesiredSaleLine } from "@shared/closedPosSaleCorrection";
import {
  companyClosedThroughTx,
  assertVoucherEditableTx,
  VoucherCorrectionError,
  VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD,
} from "../../accounting/voucherCorrection";
import { dateOnly, liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { classifyAccountType } from "../../accounting/account/accountClassification";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { writeAuditEvent } from "../../audit";
import { canCorrectClosedPosPrice, readClosedPosPriceState } from "./closedPosPriceCorrectionState";
import { valueClosedSaleChanges } from "./closedPosSaleStock";
import { postClosedSaleLegs, resolveClosedSalePayment, samePayment } from "./closedPosSalePosting";
import type { UpdatePosSaleParams, PosSaleUpdateResponseBody } from "./posEditSaleTypes";

function refuse(message: string, code = "CLOSED_POS_CORRECTION_REFUSED"): never {
  throw new VoucherCorrectionError(409, code, message);
}
/** Append current-period differences. Original voucher, lines and COGS never
 * change. The only stock writes are the exact signed quantity changes. */
export async function postClosedPosPriceCorrectionTx(
  tx: DbTransaction,
  params: UpdatePosSaleParams,
  options: { cancel?: boolean } = {}
): Promise<{ status: number; body: PosSaleUpdateResponseBody }> {
  const { currentCompanyId: companyId, voucherId, body, userId, username, userRole } = params;
  if (!canCorrectClosedPosPrice(userRole))
    throw new VoucherCorrectionError(
      403,
      "CLOSED_POS_CORRECTION_FORBIDDEN",
      "Only authorized administrators can correct closed sales"
    );
  await assertTransactionCompanyScope(tx, companyId);
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(74122,${companyId})`);
  const [company] = await tx
    .select({ type: companies.companyType, currency: companies.baseCurrency })
    .from(companies)
    .where(eq(companies.id, companyId));
  if (company?.type !== "erp" || company.currency !== "USD")
    refuse("Only ordinary USD ERP sales are supported by this correction path");
  const [original] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)))
    .for("update");
  if (
    !original ||
    original.voucherType !== "Sales" ||
    original.deletedAt ||
    original.optional ||
    original.currency !== "USD" ||
    !original.locationId ||
    voucherMutationBlockReason(original)
  )
    refuse("This is not an eligible posted USD ERP sale");
  try {
    await assertVoucherEditableTx(tx, voucherId, { companyId });
    refuse("The original is not closed; use the normal edit workflow");
  } catch (error) {
    if (!(error instanceof VoucherCorrectionError) || error.code !== VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD) throw error;
  }
  if (original.reversalOfVoucherId != null || (await liveReversalOfTx(tx, companyId, voucherId)) != null)
    refuse("A reversed sale cannot be corrected");
  const closedThrough = await companyClosedThroughTx(tx, companyId),
    date = await companyBusinessDate(companyId, tx);
  if (!closedThrough || date <= closedThrough) refuse("No current open accounting date is available");
  await tx.execute(sql`SELECT erp_assert_accounting_date_open(${companyId},${date}::date)`);
  if (
    (body.locationId != null && Number(body.locationId) !== original.locationId) ||
    (body.voucherDate != null && dateOnly(body.voucherDate) !== dateOnly(original.voucherDate))
  )
    refuse("Changing historical date or location requires a reviewed paired correction");
  if ((body as { currency?: unknown }).currency != null && (body as { currency?: unknown }).currency !== "USD")
    refuse("Currency cannot be changed");
  const [config] = await tx
    .select({ enabled: intercompanyPosConfigs.enabled })
    .from(intercompanyPosConfigs)
    .where(and(eq(intercompanyPosConfigs.sourceCompanyId, companyId), eq(intercompanyPosConfigs.enabled, true)))
    .limit(1);
  const mirror = await tx.execute(
    sql`SELECT 1 FROM accounting_posting_requests WHERE company_id=${companyId} AND source_type='intercompany-pos-src' AND source_id LIKE ${String(voucherId) + ":%"} LIMIT 1`
  );
  if (config?.enabled || mirror.rows.length) refuse("Intercompany POS requires a paired-company correction");
  const originalLines = await tx.select().from(salesItems).where(eq(salesItems.voucherId, voucherId)).for("update");
  try {
    const state = await readClosedPosPriceState(tx, original, originalLines);
    const revenueAccountId = state.revenueAccountId;
    if (revenueAccountId == null) refuse("Original revenue account is unavailable");
    const [revenue] = await tx
      .select()
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.id, revenueAccountId), eq(ledgerAccounts.companyId, companyId)));
    if (!revenue || classifyAccountType(revenue.accountType, revenue.subType) !== "income")
      refuse("Original revenue account is not an income account");
    const plan = planClosedSaleCorrection(state, options.cancel ? [] : (body.items as DesiredSaleLine[]));
    const target = options.cancel
      ? { payment: state.payment, isCreditSale: state.isCreditSale }
      : await resolveClosedSalePayment(tx, companyId, state.payment, state.isCreditSale, body);
    const changed =
      plan.changed || !samePayment(target.payment, state.payment) || target.isCreditSale !== state.isCreditSale;
    if (changed && !options.cancel && state.revision !== body.closedPeriodCorrectionRevision)
      refuse("Another correction was posted. Refresh the sale before saving.", "STALE_DOCUMENT");
    if (!changed)
      return {
        status: 200,
        body: {
          voucher: original,
          closedPeriodCorrection: true,
          correctionDate: date,
          correctionAmount: "0.00",
          grandTotal: state.total,
          cancelled: state.cancelled,
          message: "Requested state already recorded; no duplicate correction posted.",
        },
      };
    const actor = { userId, username };
    const valued = await valueClosedSaleChanges(tx, {
      companyId,
      locationId: original.locationId,
      originalId: original.id,
      revision: state.revision,
      date,
      lines: plan.lines,
      canSellNegativeStock: params.canSellNegativeStock,
      actor,
    });
    const posted = await postClosedSaleLegs(tx, {
      original,
      date,
      revision: state.revision,
      oldLines: state.lines,
      newLines: valued,
      oldPayment: state.payment,
      newPayment: target.payment,
      oldCredit: state.isCreditSale,
      newCredit: target.isCreditSale,
      revenueAccountId,
      actor,
      delta: plan.delta,
    });
    const costDelta = valued.reduce((s, l) => s.plus(l.costDelta), toMoney(0));
    await writeAuditEvent(
      {
        companyId,
        userId,
        username,
        action: options.cancel ? "cancel" : "adjust",
        tableName: "vouchers",
        recordId: original.id,
        recordIdentifier: original.voucherNumber,
        reason: "Closed-period POS correction; original unchanged",
        changes: {
          items: { old: state.lines, new: valued.flatMap((l) => (l.next ? [l.next] : [])) },
          payment: { old: state.payment, new: target.payment },
          correction: {
            new: {
              voucherIds: posted.map((v) => v.id),
              date,
              amount: plan.delta,
              costDelta: costDelta.toFixed(2),
              revision: state.revision,
            },
          },
        },
      },
      tx
    );
    return {
      status: 200,
      body: {
        voucher: posted[posted.length - 1],
        closedPeriodCorrection: true,
        correctionDate: date,
        correctionAmount: plan.delta,
        costProfitDelta: toMoney(plan.delta).minus(costDelta).toFixed(2),
        correctionVoucherIds: posted.map((v) => v.id),
        originalVoucherId: original.id,
        originalVoucherNumber: original.voucherNumber,
        grandTotal: plan.total,
        cancelled: options.cancel === true,
        message: "Correction posted on " + date + ". Original closed receipt retained.",
      },
    };
  } catch (error) {
    if (error instanceof ClosedPosPriceError) refuse(error.message);
    throw error;
  }
}
