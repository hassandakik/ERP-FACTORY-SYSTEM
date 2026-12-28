import { and, eq, sql } from "drizzle-orm";
import { companies, salesItems, vouchers, ledgerAccounts, intercompanyPosConfigs } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { ClosedPosPriceError } from "@shared/closedPosPriceCorrection";
import { planClosedSaleCorrection, type ClosedSaleLine, type DesiredSaleLine } from "@shared/closedPosSaleCorrection";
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
import { valueClosedSaleChanges, type ValuedClosedLine } from "./closedPosSaleStock";
import { postClosedSaleLegs, resolveClosedSalePayment, samePayment } from "./closedPosSalePosting";
import type { UpdatePosSaleParams, PosSaleUpdateResponseBody, VoucherRow } from "./posEditSaleTypes";
import type { PosLineTarget } from "../saleAccountingLines";
import { lockCompanyShared } from "../../../lib/companyLocks";

function refuse(message: string, code = "CLOSED_POS_CORRECTION_REFUSED"): never {
  throw new VoucherCorrectionError(409, code, message);
}
type EligibleOriginal = VoucherRow & { locationId: number };
type ClosedSaleState = Awaited<ReturnType<typeof readClosedPosPriceState>>;
type CorrectionResult = { status: number; body: PosSaleUpdateResponseBody };

function assertEligibleOriginal(original: VoucherRow | undefined): asserts original is EligibleOriginal {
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
}
/** Role, company scope, shared posting lock, company kind and the locked original. */
async function lockEligibleOriginal(tx: DbTransaction, params: UpdatePosSaleParams): Promise<EligibleOriginal> {
  const { currentCompanyId: companyId, voucherId, userRole } = params;
  if (!canCorrectClosedPosPrice(userRole))
    throw new VoucherCorrectionError(
      403,
      "CLOSED_POS_CORRECTION_FORBIDDEN",
      "Only authorized administrators can correct closed sales"
    );
  await assertTransactionCompanyScope(tx, companyId);
  await lockCompanyShared(tx, "closedPeriod", companyId);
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
  assertEligibleOriginal(original);
  return original;
}
async function assertClosedUnreversedOriginal(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  original: VoucherRow
) {
  try {
    await assertVoucherEditableTx(tx, voucherId, { companyId });
    refuse("The original is not closed; use the normal edit workflow");
  } catch (error) {
    if (!(error instanceof VoucherCorrectionError) || error.code !== VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD) throw error;
  }
  if (original.reversalOfVoucherId != null || (await liveReversalOfTx(tx, companyId, voucherId)) != null)
    refuse("A reversed sale cannot be corrected");
}
async function openCorrectionDate(tx: DbTransaction, companyId: number) {
  const closedThrough = await companyClosedThroughTx(tx, companyId),
    date = await companyBusinessDate(companyId, tx);
  if (!closedThrough || date <= closedThrough) refuse("No current open accounting date is available");
  await tx.execute(sql`SELECT erp_assert_accounting_date_open(${companyId},${date}::date)`);
  return date;
}
function assertHistoryUnchanged(body: UpdatePosSaleParams["body"], original: EligibleOriginal) {
  if (
    (body.locationId != null && Number(body.locationId) !== original.locationId) ||
    (body.voucherDate != null && dateOnly(body.voucherDate) !== dateOnly(original.voucherDate))
  )
    refuse("Changing historical date or location requires a reviewed paired correction");
  if ((body as { currency?: unknown }).currency != null && (body as { currency?: unknown }).currency !== "USD")
    refuse("Currency cannot be changed");
}
async function assertNotIntercompany(tx: DbTransaction, companyId: number, voucherId: number) {
  const [config] = await tx
    .select({ enabled: intercompanyPosConfigs.enabled })
    .from(intercompanyPosConfigs)
    .where(and(eq(intercompanyPosConfigs.sourceCompanyId, companyId), eq(intercompanyPosConfigs.enabled, true)))
    .limit(1);
  const mirror = await tx.execute(
    sql`SELECT 1 FROM accounting_posting_requests WHERE company_id=${companyId} AND source_type='intercompany-pos-src' AND source_id LIKE ${String(voucherId) + ":%"} LIMIT 1`
  );
  if (config?.enabled || mirror.rows.length) refuse("Intercompany POS requires a paired-company correction");
}
async function requireIncomeRevenueAccount(tx: DbTransaction, companyId: number, state: ClosedSaleState) {
  const revenueAccountId = state.revenueAccountId;
  if (revenueAccountId == null) refuse("Original revenue account is unavailable");
  const [revenue] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, revenueAccountId), eq(ledgerAccounts.companyId, companyId)));
  if (!revenue || classifyAccountType(revenue.accountType, revenue.subType) !== "income")
    refuse("Original revenue account is not an income account");
  return revenueAccountId;
}
function unchangedCorrectionResult(original: VoucherRow, date: string, state: ClosedSaleState): CorrectionResult {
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
}
type PostedCorrection = {
  original: EligibleOriginal;
  date: string;
  state: ClosedSaleState;
  plan: ReturnType<typeof planClosedSaleCorrection>;
  target: { payment: PosLineTarget; isCreditSale: boolean };
  valued: ValuedClosedLine[];
  posted: VoucherRow[];
  cancel: boolean | undefined;
};
async function writeCorrectionAudit(tx: DbTransaction, params: UpdatePosSaleParams, c: PostedCorrection) {
  const { currentCompanyId: companyId, userId, username } = params;
  const costDelta = c.valued.reduce((s, l) => s.plus(l.costDelta), toMoney(0));
  await writeAuditEvent(
    {
      companyId,
      userId,
      username,
      action: c.cancel ? "cancel" : "adjust",
      tableName: "vouchers",
      recordId: c.original.id,
      recordIdentifier: c.original.voucherNumber,
      reason: "Closed-period POS correction; original unchanged",
      changes: {
        items: { old: c.state.lines, new: c.valued.flatMap((l) => (l.next ? [l.next] : [])) },
        payment: { old: c.state.payment, new: c.target.payment },
        correction: {
          new: {
            voucherIds: c.posted.map((v) => v.id),
            date: c.date,
            amount: c.plan.delta,
            costDelta: costDelta.toFixed(2),
            revision: c.state.revision,
          },
        },
      },
    },
    tx
  );
  return costDelta;
}
function postedCorrectionResult(c: PostedCorrection, costDelta: ReturnType<typeof toMoney>): CorrectionResult {
  return {
    status: 200,
    body: {
      voucher: c.posted[c.posted.length - 1],
      closedPeriodCorrection: true,
      correctionDate: c.date,
      correctionAmount: c.plan.delta,
      costProfitDelta: toMoney(c.plan.delta).minus(costDelta).toFixed(2),
      correctionVoucherIds: c.posted.map((v) => v.id),
      originalVoucherId: c.original.id,
      originalVoucherNumber: c.original.voucherNumber,
      grandTotal: c.plan.total,
      cancelled: c.cancel === true,
      message: "Correction posted on " + c.date + ". Original closed receipt retained.",
    },
  };
}
async function planAndPostCorrection(
  tx: DbTransaction,
  params: UpdatePosSaleParams,
  ctx: { original: EligibleOriginal; originalLines: ClosedSaleLine[]; date: string; cancel: boolean | undefined }
): Promise<CorrectionResult> {
  const { currentCompanyId: companyId, body, userId, username } = params;
  const { original, date, cancel } = ctx;
  const state = await readClosedPosPriceState(tx, original, ctx.originalLines);
  const revenueAccountId = await requireIncomeRevenueAccount(tx, companyId, state);
  const plan = planClosedSaleCorrection(state, cancel ? [] : (body.items as DesiredSaleLine[]));
  const target = cancel
    ? { payment: state.payment, isCreditSale: state.isCreditSale }
    : await resolveClosedSalePayment(tx, companyId, state.payment, state.isCreditSale, body);
  const changed =
    plan.changed || !samePayment(target.payment, state.payment) || target.isCreditSale !== state.isCreditSale;
  if (changed && !cancel && state.revision !== body.closedPeriodCorrectionRevision)
    refuse("Another correction was posted. Refresh the sale before saving.", "STALE_DOCUMENT");
  if (!changed) return unchangedCorrectionResult(original, date, state);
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
  const correction: PostedCorrection = { original, date, state, plan, target, valued, posted, cancel };
  const costDelta = await writeCorrectionAudit(tx, params, correction);
  return postedCorrectionResult(correction, costDelta);
}
/** Append current-period differences. Original voucher, lines and COGS never
 * change. The only stock writes are the exact signed quantity changes. */
export async function postClosedPosPriceCorrectionTx(
  tx: DbTransaction,
  params: UpdatePosSaleParams,
  options: { cancel?: boolean } = {}
): Promise<CorrectionResult> {
  const { currentCompanyId: companyId, voucherId, body } = params;
  const original = await lockEligibleOriginal(tx, params);
  await assertClosedUnreversedOriginal(tx, companyId, voucherId, original);
  const date = await openCorrectionDate(tx, companyId);
  assertHistoryUnchanged(body, original);
  await assertNotIntercompany(tx, companyId, voucherId);
  const originalLines = await tx.select().from(salesItems).where(eq(salesItems.voucherId, voucherId)).for("update");
  try {
    return await planAndPostCorrection(tx, params, { original, originalLines, date, cancel: options.cancel });
  } catch (error) {
    if (error instanceof ClosedPosPriceError) refuse(error.message);
    throw error;
  }
}
