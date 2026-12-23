import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { LinkedPurchaseRequest, PurchaseDocument, ReadyLinkedPurchasePlan } from "hmd-system-connector/purchasing";
import type { DbTransaction } from "../../db";
import { assertPostingLedgerLeavesTx } from "../accounting/postableLedgerAccountPolicy";
import {
  planPostingDetailed,
  applyPosting,
  authorizeAccountingMutation,
  revision,
  type ConnectorActor,
  type CashRequest,
} from "./accountingMutationSupport";

export async function parentSettlement(
  context: unknown,
  tx: DbTransaction,
  actor: ConnectorActor,
  companyId: number,
  { input, doc }: { input: LinkedPurchaseRequest; doc: PurchaseDocument }
) {
  const pay = input.parentPayment;
  if (!pay) return null;
  if (!(await authorizeAccountingMutation(context, actor, companyId))) throw new Error("Parent payment access denied");
  const account = (
    await tx.execute<{
      code: string;
      name: string;
    }>(sql`select a.code,a.name from ledger_accounts a join companies c on c.id=a.company_id
where a.company_id=${companyId} and a.id=${pay.accountId} and a.active and not a.is_hidden and a.deleted_at is null
and a.account_type='Cash' and c.base_currency='USD' and coalesce(a.opening_balance_currency,'USD')='USD' for share of a,c`)
  ).rows[0];
  if (
    !account ||
    new Set(pay.charges).size !== pay.charges.length ||
    pay.charges.some((k) => !new Decimal(doc.charges[k]).gt(0))
  )
    throw new Error("Invalid parent payment");
  await assertPostingLedgerLeavesTx(tx, companyId, [pay.accountId]);
  const amount = pay.charges.reduce((n, k) => n.plus(doc.charges[k]), new Decimal(0)).toFixed(2);
  if (!new Decimal(amount).gt(0) || new Decimal(amount).gte(doc.grandTotal))
    throw new Error("Invalid charge settlement");
  const request: CashRequest = {
    businessDate: input.importDate,
    currency: "USD",
    clientReference: revision([companyId, input.containerNumber, input.importDate, input.externalSupplierId]),
    reason: `Linked import ${input.containerNumber} – ${pay.charges.join(", ")}`,
    cashAccountKind: "ledger",
    cashAccountId: pay.accountId,
    counterpartKind: "supplier",
    counterpartId: input.externalSupplierId,
    amount,
  };
  const result = await planPostingDetailed(context, actor, companyId, "payment_post", request);
  if (result.status !== "ready") throw new Error("Parent settlement unavailable");
  const lines: ReadyLinkedPurchasePlan["journal"] = [
    {
      companyId,
      voucherKey: "parent-payment",
      targetType: "supplier",
      targetId: input.externalSupplierId,
      side: "debit",
      amount,
    },
    { companyId, voucherKey: "parent-payment", targetType: "account", targetId: pay.accountId, side: "credit", amount },
  ];
  return {
    lines,
    revision: revision([account, result.effect]),
    post: () =>
      applyPosting(
        context,
        actor,
        companyId,
        { key: "payment_post", plan: { request, effect: result.effect }, idempotencyKey: request.clientReference },
        true
      ),
  };
}
