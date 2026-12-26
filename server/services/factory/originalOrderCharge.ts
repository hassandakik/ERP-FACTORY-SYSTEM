import { and, eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { customerLedgerAccountTx } from "../accounting/perpetualInventory/customerLedgerAccount";

import { postFactoryVoucherTx } from "../factory/factory-voucher-posting/factoryVoucherPosting";
import { customerOrderCharges } from "@shared/schema";
import { defined } from "@shared/defined";
import type {
  CombinedInvoiceScope,
  LoadedPlan,
} from "../../routes/factory/customer-orders/loading-dispatch-combined-invoice/loadCombinedInvoicePlanTxHelpers";
import { MoneyDecimal } from "../../lib/money";
export type InvoiceTransaction = DbTransaction;
export { customerLedgerAccountTx };
export async function postOriginalOrderCharge(
  tx: DbTransaction,
  s: CombinedInvoiceScope,
  c: LoadedPlan["plan"]["originalCharges"][number],
  customerLedger: Awaited<ReturnType<typeof customerLedgerAccountTx>>,
  customerId: number
) {
  const amount = new MoneyDecimal(String(c.amount ?? "0"));
  const { voucher } = await postFactoryVoucherTx(tx, {
    companyId: s.companyId,
    voucherNumber: `FDOC-${s.companyId}-${s.orderId}-${c.id}`,
    voucherDate: s.postingDate,
    description: `Original order charge: ${c.name}, consolidated loading ${s.orderId}`,
    source: {
      sourceType: "factory-dispatch-order-charge",
      sourceId: `${s.companyId}:${s.orderId}:${c.id}`,
      phase: "invoice",
    },
    actor: { userId: s.userId, username: s.username },
    lines: [
      { ledgerAccountId: customerLedger, customerId, debit: amount, narration: c.name },
      {
        ledgerAccountId: defined(c.ledgerAccountId, "charge ledger account"),
        credit: amount,
        narration: c.name,
      },
    ],
  });

  await tx
    .update(customerOrderCharges)
    .set({ voucherId: voucher.id })
    .where(and(eq(customerOrderCharges.id, c.id), eq(customerOrderCharges.orderId, s.orderId)));
  return voucher.id;
}
