import { and, eq, isNull } from "drizzle-orm";
import { vouchers, voucherEntries, ledgerAccounts, type PurchaseOrder } from "@shared/schema";
import { SecurityFault } from "hmd-system-connector/security";
import { storedCents } from "../../routes/containers/containerChargeSync";
import { resyncPurchaseOrderVoucher } from "../../routes/containers/containerFreightWriteRoutesVoucherResync";
import { syncPurchaseOrderGitTx } from "../accounting/perpetualInventory/stockReceipts";
import { openPeriodRevision } from "./accountingMutationSupport";
import type { connectorTransaction } from "./connectorTransaction";
import type { purchaseFreightAmounts } from "../../routes/containers/purchaseFreightAmounts";
type Tx = ReturnType<typeof connectorTransaction>;
type Amounts = ReturnType<typeof purchaseFreightAmounts>;
function refuse(): never {
  throw new SecurityFault("approval_conflict");
}
async function purchaseLines(tx: Tx, order: PurchaseOrder, voucherId: number, total: Amounts["oldLocalVoucherTotal"]) {
  const lines = await tx
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, voucherId))
    .orderBy(voucherEntries.id)
    .for("update");
  if (
    lines.length !== 2 ||
    lines.some((l) => l.companyId !== order.companyId || (l.transactionCurrency && l.transactionCurrency !== "USD"))
  )
    refuse();
  const debit = lines.find((l) => storedCents(l.debitAmount).eq(total) && storedCents(l.creditAmount).isZero());
  const credit = lines.find((l) => storedCents(l.creditAmount).eq(total) && storedCents(l.debitAmount).isZero());
  if (!debit?.ledgerAccountId || credit?.supplierId !== order.supplierId) refuse();
  const [account] = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, order.companyId),
        eq(ledgerAccounts.id, debit.ledgerAccountId),
        eq(ledgerAccounts.active, true),
        eq(ledgerAccounts.isHidden, false),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .for("share");
  if (!account) refuse();
  return lines;
}
export async function lockPurchasePosting(tx: Tx, order: PurchaseOrder, amounts: Amounts) {
  if (!order.voucherId) return null;
  if (
    order.currency !== "USD" ||
    order.freightPaidBy !== "supplier" ||
    order.freightParentAccountId ||
    order.freightOwnAccountId
  )
    refuse();
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, order.companyId),
        eq(vouchers.id, order.voucherId),
        eq(vouchers.voucherType, "Purchase"),
        eq(vouchers.currency, "USD"),
        isNull(vouchers.deletedAt)
      )
    )
    .for("update");
  if (
    !voucher ||
    voucher.optional ||
    !amounts.oldLocalVoucherTotal.gt(0) ||
    !storedCents(voucher.totalAmount).eq(amounts.oldLocalVoucherTotal)
  )
    refuse();
  await openPeriodRevision(tx, order.companyId, voucher.voucherDate);
  const lines = await purchaseLines(tx, order, voucher.id, amounts.oldLocalVoucherTotal);
  return { voucher, lines };
}
export async function applyPurchasePosting(
  tx: Tx,
  order: PurchaseOrder,
  amounts: Amounts,
  actor: { userId: string; username: string }
) {
  if (!order.voucherId) return;
  if (!amounts.newLocalVoucherTotal.gt(0)) refuse();
  await resyncPurchaseOrderVoucher({
    ...amounts,
    existingPO: order,
    tx,
    req: { session: actor },
    voucherTotalMismatch: false,
    _pfParentId: null,
    _isSameCompanyOrNoInterco: true,
    _freightNarration: "Freight - " + order.poNumber,
  });
  await syncPurchaseOrderGitTx(tx, order.companyId, order.id);
  await purchaseLines(tx, order, order.voucherId, amounts.newLocalVoucherTotal);
}
