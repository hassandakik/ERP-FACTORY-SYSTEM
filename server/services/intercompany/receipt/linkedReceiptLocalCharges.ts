import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { postErpVoucherTx, type ErpVoucherLine } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { findOrCreateImportChargeAccounts } from "../../containers/offload-lifecycle/charge-accounts";
import { allocateByWeights, cents, exactPositiveQuantity, requireCostEqual } from "../payment-core/tradeRevisionMath";
import { sumMoney } from "../../../lib/money";
import { hasCommittedHistoricalLifecycleAuthority } from "../historical-receipt/committedHistoricalLifecycleAuthority";
import { IntercompanyEditError, type EditIdentity, type TradeData } from "../tradeSyncLoadTradeTx";
import { LINKED_LOCAL_CHARGE_CREDIT_TYPES } from "@shared/linkedLocalChargeAccounts";
import type { Phase5ReceivedStockLine } from "../planLinkedTradeReceipt";
import { intercompanyReceiptLocalChargeVouchers, ledgerAccounts } from "@shared/schema";

export type LinkedLocalCharge = {
  kind: "duties" | "transport" | "additional";
  description: string;
  amount: string;
  creditAccountId: number;
};
const expenseCodes = {
  duties: ["DUTIES", "Duties"],
  transport: ["TRANSPORT", "Transport Charges"],
  additional: ["ADDITIONAL_CHARGES", "Additional Container Charges"],
} as const;
const expenseTypes = new Set(["Expense", "Direct Expense", "Indirect Expense"]);
const creditTypes = LINKED_LOCAL_CHARGE_CREDIT_TYPES;
const refuse = (message: string) => new IntercompanyEditError("IC_LOCAL_CHARGE_ACCOUNT", message, 422);

/** Normalized exact cents form part of the idempotent receipt fingerprint. */
export function normalizeLinkedLocalCharges(input: unknown): LinkedLocalCharge[] {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 100) throw refuse("Invalid local charge list");
  let duties = 0,
    transport = 0;
  return input.map((raw) => {
    if (
      !raw ||
      typeof raw !== "object" ||
      !["duties", "transport", "additional"].includes(raw.kind) ||
      typeof raw.description !== "string" ||
      !raw.description.trim() ||
      raw.description.trim().length > 180 ||
      typeof raw.amount !== "string" ||
      !/^\d+(?:\.\d{1,2})?$/.test(raw.amount) ||
      raw.amount.length > 20 ||
      !cents(raw.amount).gt(0) ||
      !Number.isSafeInteger(raw.creditAccountId) ||
      raw.creditAccountId <= 0
    )
      throw refuse("Each local charge requires a positive exact USD amount, description and receiving-company account");
    if ((raw.kind === "duties" && ++duties > 1) || (raw.kind === "transport" && ++transport > 1))
      throw refuse("Duplicate duties or transport charge");
    return {
      kind: raw.kind,
      description: raw.description.trim(),
      amount: cents(raw.amount).toFixed(2),
      creditAccountId: raw.creditAccountId,
    };
  });
}

/** Match the familiar offload's per-bale allocation. Keep base resale cents
 * intact and allocate only the local charge total by received quantity. */
export function addLinkedLocalChargesToReceipt(rows: readonly Phase5ReceivedStockLine[], total: string) {
  if (!/^\d+\.\d{2}$/.test(total)) throw new Error("Invalid local charge total");
  if (cents(total).isZero()) return [...rows];
  const allocations = allocateByWeights(
    cents(total),
    rows.map((r) => exactPositiveQuantity(r.quantity))
  );
  const result = rows.map((row, i) => ({ ...row, value: cents(row.value).plus(allocations[i]).toFixed(2) }));
  requireCostEqual(
    "Full receipt with local charges",
    sumMoney(result.map((r) => r.value)),
    sumMoney(rows.map((r) => r.value)).plus(total)
  );
  return result;
}

/** Payments belong only to the receiving ERP. Original periodic books use
 * the same expense codes as ordinary offload; perpetual/GIT capitalizes
 * the extra value directly in inventory. No Properties or supplier leg.
 */
export async function postLinkedLocalChargesTx(
  tx: DbTransaction,
  data: TradeData,
  inventoryAccountId: number,
  basis: "git" | "historical-periodic",
  day: string,
  actor: EditIdentity,
  charges: readonly LinkedLocalCharge[],
  disposableRehearsal = false,
  sourceRevision?: string
) {
  if (!charges.length) return { total: "0.00", voucherId: null, vouchers: [] };
  const firstExcelReceipt = buildFirstExcelReceipt(data, basis, sourceRevision);
  const isHistoricalReceipt = () =>
    data.originKind === "historical-po" &&
    (hasCommittedHistoricalLifecycleAuthority(tx, data.trade.id, "receipt") ||
      (disposableRehearsal &&
        process.env.NODE_ENV === "test" &&
        hasRolePermission(actor.actorRole, "system.developer")));
  const authorizedHistoricalReceipt = isHistoricalReceipt();
  if (!firstExcelReceipt && !authorizedHistoricalReceipt)
    throw refuse("Local linked charges require a first confirmed Excel receipt or an authorized historical receipt");
  const companyId = data.trade.destinationCompanyId;
  if (actor.initiatingCompanyId !== companyId)
    throw refuse("Post local offload charges from the receiving ERP company");
  await verifyChargeAccountsTx(tx, data, inventoryAccountId, charges); // Like the ordinary offload: one Payment voucher per charge, e.g.
  // "Duties paid for <container>" and "Transport charges paid for <container>".
  const vouchers: { position: number; kind: LinkedLocalCharge["kind"]; amount: string; voucherId: number }[] = [];
  for (const [position, c] of charges.entries()) {
    let debitAccountId = inventoryAccountId;
    if (basis === "historical-periodic") {
      debitAccountId = await chargeExpenseTx(tx, companyId, c);
    }
    const narration = linkedLocalChargePhrase(c, data.physical.containerNumber);
    const lines: ErpVoucherLine[] = [
      { ledgerAccountId: debitAccountId, debit: c.amount, narration },
      { ledgerAccountId: c.creditAccountId, credit: c.amount, narration },
    ];
    const posted = await postErpVoucherTx(tx, {
      companyId,
      voucherType: "Payment",
      voucherDate: day,
      sourceModule: "INTERCOMPANY_CONTAINER",
      description: narration,
      source: { type: "ic-linked-local-offload-charge", id: `${data.trade.id}:${position}`, revision: sourceRevision },
      actor: { userId: actor.actorUserId, reason: "Confirmed local offload charges" },
      lines,
    });
    if (posted.replayed)
      throw new Error("Local charge payment exists without matching completed receipt; reconcile before retry");
    await tx.insert(intercompanyReceiptLocalChargeVouchers).values({
      tradeId: data.trade.id,
      destinationCompanyId: companyId,
      receiptGeneration: sourceRevision ?? "",
      position,
      kind: c.kind,
      amount: c.amount,
      voucherId: posted.voucher.id,
    });
    vouchers.push({ position, kind: c.kind, amount: c.amount, voucherId: posted.voucher.id });
  }
  const total = sumMoney(charges.map((c) => c.amount)).toFixed(2);
  return { total, voucherId: vouchers[0].voucherId, vouchers };
}

function buildFirstExcelReceipt(
  data: TradeData,
  basis: "git" | "historical-periodic",
  sourceRevision: string | undefined
) {
  return data.originKind === "excel" && basis === "git" && !sourceRevision;
}

/** Narration of a local charge payment, as the ordinary offload words it. */
export function linkedLocalChargePhrase(
  charge: Pick<LinkedLocalCharge, "kind" | "description">,
  containerNumber: string
) {
  const label =
    charge.kind === "duties"
      ? "Duties"
      : charge.kind === "transport"
        ? "Transport charges"
        : charge.description.trim() || "Additional charges";
  return label + " paid for " + containerNumber;
}

async function lockChargeAccounts(tx: DbTransaction, companyId: number, ids: number[]) {
  const selected = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        inArray(ledgerAccounts.id, ids),
        isNull(ledgerAccounts.deletedAt),
        eq(ledgerAccounts.active, true)
      )
    )
    .for("update");
  if (selected.length !== ids.length)
    throw refuse(
      "A selected local charge account is missing, inactive or belongs to another company. Refresh and choose the cash, bank, agent or payable account the charge was paid from."
    );
  return selected;
}
async function verifyChargeAccountsTx(
  tx: DbTransaction,
  data: TradeData,
  inventoryAccountId: number,
  charges: readonly LinkedLocalCharge[]
) {
  const companyId = data.trade.destinationCompanyId;
  await assertTransactionCompanyScope(tx, companyId);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('linked-local-offload-accounts'),${companyId})`);
  const ids = [...new Set(charges.map((c) => c.creditAccountId))];
  const selected = await lockChargeAccounts(tx, companyId, ids);
  const reserved = new Set([
    inventoryAccountId,
    data.policy.destinationGitAccountId,
    data.policy.destinationPayableAccountId,
  ]);
  const invalid = selected.filter((a) => !creditTypes.has(a.accountType) || reserved.has(a.id));
  if (invalid.length)
    throw refuse(
      `Local charges must be paid from a cash, bank, asset, liability or Loans (agent) account, not ${invalid.map((a) => `"${a.name}" (${a.accountType})`).join(", ")}. The charge is already added to the received stock value; choose the account that paid it or is owed for it.`
    );
  const forbidden = await tx.execute<{
    id: number;
  }>(sql`SELECT a.id FROM public.ledger_accounts a WHERE a.id IN (${sql.join(
    ids.map((id) => sql`${id}`),
    sql`,`
  )})
    AND (EXISTS(SELECT 1 FROM public.intercompany_account_links l WHERE l.active AND a.id IN(l.source_ledger_account_id,l.dest_ledger_account_id))
    OR EXISTS(SELECT 1 FROM public.company_settings s WHERE s.company_id=${companyId} AND s.parent_credit_account_id=a.id)
    OR EXISTS(SELECT 1 FROM public.properties_cutover_reporting_pairs p WHERE a.id IN(p.left_ledger_account_id,p.right_ledger_account_id)))`);
  if (forbidden.rows.length) throw refuse("Local offload charges cannot credit an enrolled intercompany account");
}
async function chargeExpenseTx(tx: DbTransaction, companyId: number, c: LinkedLocalCharge) {
  const [code, name] = expenseCodes[c.kind];
  let expense = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, code), isNull(ledgerAccounts.deletedAt))
    )
    .limit(2);
  if (!expense.length) {
    const helper = await findOrCreateImportChargeAccounts(tx, companyId);
    const id = await helper.expense(code, name);
    expense = await tx
      .select()
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, id)))
      .limit(2);
  }
  if (expense.length !== 1 || !expense[0].active || expense[0].deletedAt || !expenseTypes.has(expense[0].accountType))
    throw new Error("Existing local import expense account is unavailable or ambiguous: " + code);
  return expense[0].id;
}
