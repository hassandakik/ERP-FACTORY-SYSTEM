import { and, eq, isNull } from "drizzle-orm";
import { accountingPostingRequests as requests, vouchers, voucherEntries as entries } from "@shared/schema";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { ledgerAccountByCodeTx } from "../accounting/perpetualInventory/linkedJournal";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import type { TradeData, EditIdentity } from "./tradeSyncLoadTradeTx";
import type { Credit } from "./reopenReturnedReceipt";

type Expected = { account: number | null; supplier: number | null; amount: string };

async function verifyCredit(tx: DbTransaction, credit: Credit, company: number,
  side: "source" | "destination", expected: Expected[]) {
  const id = defined(credit.voucherIds[side === "source" ? 0 : 1], "credit journal");
  const rows = await tx.select({ entry: entries }).from(entries)
    .innerJoin(vouchers, eq(vouchers.id, entries.voucherId))
    .innerJoin(requests, eq(requests.voucherId, vouchers.id))
    .where(and(eq(entries.companyId, company), eq(vouchers.companyId, company), eq(requests.companyId, company),
      eq(vouchers.id, id), eq(vouchers.optional, false), isNull(vouchers.deletedAt),
      isNull(vouchers.reversalOfVoucherId), eq(vouchers.currency, "USD"), eq(vouchers.voucherType, "Journal"),
      eq(requests.sourceId, String(credit.revisionId)), eq(requests.sourceType, "ic-partial-return-" + side)))
    .for("update");
  for (const { entry } of rows) {
    const index = expected.findIndex(e => e.account === entry.ledgerAccountId && e.supplier === entry.supplierId &&
      toMoney(entry.debitAmount ?? 0).minus(entry.creditAmount ?? 0).eq(e.amount));
    if (index < 0) throw Error("Posted return journal changed");
    expected.splice(index, 1);
  }
  if (expected.length) throw Error("Missing posted return credit");
}

export async function reclassReturnTx(tx: DbTransaction, data: TradeData, credit: Credit, actor: EditIdentity) {
  const { trade, policy } = data;
  const companyId = trade.destinationCompanyId;
  const inventory = defined(data.received?.inventoryAccountId, "inventory");
  const transit = defined(policy.destinationGitAccountId, "goods in transit");
  if (transit !== data.received?.gitAccountId) throw Error("Transit account changed");
  const variance = await ledgerAccountByCodeTx(tx, companyId, "SUPPLIER_RETURN_COST_VARIANCE",
    "Supplier Return Landed-Cost Variance", "Indirect Expense");
  const diff = toMoney(credit.inventoryRelief).minus(credit.totalCredit);
  await verifyCredit(tx, credit, trade.sourceCompanyId, "source", [
    { account: null, supplier: defined(data.source[0].po.supplierId, "supplier"), amount: credit.totalCredit },
    { account: defined(policy.sourceReceivableAccountId, "receivable"), supplier: null,
      amount: toMoney(credit.totalCredit).negated().toFixed(2) },
  ]);
  await verifyCredit(tx, credit, companyId, "destination", [
    { account: null, supplier: defined(policy.destinationSupplierId, "supplier"), amount: credit.totalCredit },
    { account: inventory, supplier: null, amount: toMoney(credit.inventoryRelief).negated().toFixed(2) },
    ...(diff.isZero() ? [] : [{ account: variance, supplier: null, amount: diff.toFixed(2) }]),
  ]);
  const narration = "Carry retained supplier credit to transit / " + data.physical.containerNumber;
  const result = await postErpVoucherTx(tx, {
    companyId, voucherType: "Journal", currency: "USD", voucherDate: credit.postingDate,
    sourceModule: "INTERCOMPANY_CONTAINER", description: narration,
    source: { type: "ic-return-reopen-git", id: credit.revisionId },
    actor: { userId: actor.actorUserId, reason: narration },
    lines: [
      { ledgerAccountId: inventory, debit: credit.inventoryRelief, narration },
      { ledgerAccountId: transit, credit: credit.totalCredit, narration },
      ...(diff.isZero() ? [] : [{ ledgerAccountId: variance, narration,
        ...(diff.gt(0) ? { credit: diff.toFixed(2) } : { debit: diff.negated().toFixed(2) }) }]),
    ],
  });
  if (result.replayed) throw Error("Return already reclassified");
  return result.voucher.id;
}
