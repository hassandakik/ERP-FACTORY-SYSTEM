import { authorizeRetailSaleRead } from "./retailSaleAuthorization";
import Decimal from "decimal.js";
import type { PoolClient } from "pg";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import { admin, digest, exact, mutation, one } from "./moduleSupport";
import { connectorTransaction } from "./connectorTransaction";
import { openPeriodRevision } from "./accountingMutationSupport";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import {
  createRetailSaleInTx,
  createRetailReturnInTx,
  prepareRetailSalePricing,
} from "../retail/retail-sale/retailSaleService";
import {
  validateRetailShiftTx,
  refundRetailPaymentsTx,
  postRetailRefundAccountingTx,
} from "../retail/retail-financial/retailFinancialService";
import { loadRetailSaleHistory } from "../retail/retail-sale/loadRetailSaleHistory";
import { stable } from "./posDraftValues";

type Shift = { locationId: number; shiftId: number; clientReference: string };
type Sale = Shift & {
  paymentAccountKind: string;
  paymentAccountId: number;
  items: { variantId: number; quantity: string }[];
};
type Refund = Shift & { saleId: number; items: { saleItemId: number; quantity: string }[] };
const cashier = admin(["retail"]);
async function checkout(db: PoolClient, c: number, userId: string, r: Shift) {
  const tx = connectorTransaction(db);
  if (!(await authorizeRetailSaleRead(db, { employeeId: userId }, c, r.locationId)))
    throw Error("Retail sale scope denied");
  const input = { companyId: c, locationId: r.locationId, shiftId: r.shiftId, userId };
  const shift = await validateRetailShiftTx(tx, input);
  if (!shift?.cashAccountId) throw Error("Cash shift required");
  const accountId = shift.cashAccountId;
  const accounts = await one<{ revenueAccountId: number; cogsAccountId: number; inventoryAccountId: number }>(
    db,
    `
 select a.sales_revenue_ledger_account_id "revenueAccountId",a.cogs_ledger_account_id "cogsAccountId",a.inventory_asset_ledger_account_id "inventoryAccountId"
 from retail_accounting_settings a join locations l on l.company_id=a.company_id and l.id=a.location_id and l.active and l.deleted_at is null
 join companies co on co.id=a.company_id and co.base_currency='USD'
 join pos_shifts s on s.location_id=l.id and s.company_id=l.company_id and s.id=$3 and s.status='open' and s.cash_account_id=$4
 join ledger_accounts cash on cash.company_id=a.company_id and cash.id=$4 and cash.account_type='Cash' and cash.active and cash.deleted_at is null and coalesce(cash.opening_balance_currency,'USD')='USD'
 where a.company_id=$1 and a.location_id=$2 and exists(select from retail_inventory_openings where company_id=$1)
 and not exists(select from retail_pos_settings where company_id=$1 and tax_enabled)
 and not exists(select from retail_promotions where company_id=$1 and active) for update of s,a`,
    [c, r.locationId, r.shiftId, accountId]
  );
  if (new Set([accountId, ...Object.values(accounts)]).size !== 4 || Object.values(accounts).some((id) => !id))
    throw Error("Invalid accounting setup");
  const day = await companyBusinessDate(c, tx);
  const periodRevision = digest(await openPeriodRevision(tx, c, day));
  const base = {
    companyId: c,
    locationId: r.locationId,
    shiftId: r.shiftId,
    operatorId: userId,
    currency: "USD",
    shiftOpen: true,
    ordinaryStock: true,
    costVerified: true,
    periodRevision,
    ...accounts,
  };
  function journals(voucherKey: string, total: string, cost: string, refund = false) {
    const line = (id: number, debit: boolean, amount: string) => ({
      voucherKey,
      accountKind: "ledger",
      accountId: id,
      side: debit !== refund ? "debit" : "credit",
      amount,
    });
    return [
      line(accountId, true, total),
      line(accounts.revenueAccountId, false, total),
      line(accounts.cogsAccountId, true, cost),
      line(accounts.inventoryAccountId, false, cost),
    ];
  }
  return { input, tx, base, accountId, journals };
}
async function stock(db: PoolClient, c: number, locationId: number, variantId: number) {
  return one<{ quantity: string; average_cost: string; selling_price: string }>(
    db,
    `select i.quantity,i.average_cost,v.selling_price from retail_variant_inventory i join retail_product_variants v on v.id=i.variant_id and v.company_id=i.company_id and v.active
 where i.company_id=$1 and i.location_id=$2 and i.variant_id=$3 and i.sack_value_basis is null and i.average_cost>0
 and not exists(select from retail_active_holds where company_id=$1 and location_id=$2 and variant_id=$3 and reserved>0) for update of i,v`,
    [c, locationId, variantId]
  );
}
type Journal = ReturnType<Awaited<ReturnType<typeof checkout>>["journals"]>;
async function verify(
  db: PoolClient,
  c: number,
  location: number,
  { lines, journals }: { lines: { variantId: number; afterQuantity: string }[]; journals: Journal },
  id: number | null
) {
  if (!id) throw Error("Missing posted voucher");
  const entries = await db.query<{ ledger_account_id: number; debit_amount: string; credit_amount: string }>(
    `select ledger_account_id,coalesce(debit_amount,0) debit_amount,coalesce(credit_amount,0) credit_amount from voucher_entries e join vouchers v on v.id=e.voucher_id and v.company_id=e.company_id where e.company_id=$1 and e.voucher_id=$2 and v.deleted_at is null and v.currency='USD'`,
    [c, id]
  );
  if (
    entries.rows.length !== 4 ||
    journals.some(
      (j) =>
        !entries.rows.some(
          (row) =>
            row.ledger_account_id === j.accountId &&
            exact(row.debit_amount) === (j.side === "debit" ? j.amount : "0.00") &&
            exact(row.credit_amount) === (j.side === "credit" ? j.amount : "0.00")
        )
    )
  )
    throw Error("Unexpected journal");
  for (const line of lines)
    if (exact((await stock(db, c, location, line.variantId)).quantity, 3) !== line.afterQuantity)
      throw Error("Unexpected stock");
}
function units(q: string) {
  const value = new Decimal(q);
  if (!value.isInteger() || value.lte(0) || value.gt(1000000)) throw Error("Whole units required");
  return value.toNumber();
}
const sale = mutation("retail_sale_post", cashier, async (db, c, r: Sale, actor) => {
  const { input, tx, base, accountId, journals } = await checkout(db, c, actor.employeeId, r);
  if (r.paymentAccountKind !== "ledger" || r.paymentAccountId !== accountId) return null;
  const sourceKey = "retail_sale_post:" + c + ":" + r.clientReference;
  const items = r.items.map((i) => ({ variantId: i.variantId, quantity: units(i.quantity) }));
  const lines = [];
  for (const { variantId, quantity } of items) {
    const row = await stock(db, c, r.locationId, variantId);
    const beforeQuantity = exact(row.quantity, 3),
      after = new Decimal(beforeQuantity).minus(quantity);
    if (after.isNegative()) return null;
    const unitPrice = exact(row.selling_price),
      gross = new Decimal(unitPrice).times(quantity).toFixed(2);
    lines.push({
      variantId,
      quantity: quantity.toFixed(3),
      beforeQuantity,
      afterQuantity: after.toFixed(3),
      unitPrice,
      gross,
      discount: "0.00",
      net: gross,
      cost: exact(new Decimal(row.average_cost).times(quantity).toString()),
    });
  }
  const { priced } = await prepareRetailSalePricing(tx, { companyId: c, items });
  const total = Decimal.sum(...lines.map((l) => l.net)).toFixed(2),
    totalCost = Decimal.sum(...lines.map((l) => l.cost)).toFixed(2);
  if (priced.taxAmount || priced.discountTotal || new Decimal(priced.totalAmount).toFixed(2) !== total) return null;
  const tender = { accountKind: "ledger", accountId, paymentKind: "cash", amount: total };
  const effect = {
    ...base,
    revision: digest([base, lines, tender]),
    sourceKey,
    lines,
    subtotal: total,
    total,
    totalCost,
    tender,
    tax: "0.00",
    discount: "0.00",
    stockOverride: false,
    journals: journals(sourceKey, total, totalCost),
  };
  return {
    table: "retail_pos_sales",
    effect,
    async save() {
      const posted = await createRetailSaleInTx(tx, {
        ...input,
        items,
        idempotencyKey: sourceKey,
        canSellNegativeStock: false,
        payments: [{ method: "cash", ledgerAccountId: accountId, amount: total }],
      });
      if (posted.replayed) throw Error("Existing sale");
      const header = await one<{ voucher: number }>(
        db,
        `select s.accounting_voucher_id voucher from retail_pos_sales s join retail_pos_payments p on p.sale_id=s.id and p.company_id=s.company_id
 where s.company_id=$1 and s.id=$2 and s.total_amount=$3 and s.status='completed' and p.amount=$3 and p.ledger_account_id=$4 and p.method='cash' and p.shift_id=$5`,
        [c, posted.saleId, total, accountId, r.shiftId]
      );
      await verify(db, c, r.locationId, effect, header.voucher);
      return posted.saleId;
    },
  };
});
const refund = mutation("retail_return", cashier, async (db, c, r: Refund, actor) => {
  const { input, tx, base, accountId, journals } = await checkout(db, c, actor.employeeId, r);
  const result = await planRefundLines(db, c, r, accountId);
  if (!result) return null;
  const { lines, items, history } = result;
  const sourceKey = "retail-return:" + c + ":" + r.saleId + ":" + r.clientReference;
  const totalRefund = Decimal.sum(...lines.map((l) => l.refundAmount)).toFixed(2),
    totalRestoredCost = Decimal.sum(...lines.map((l) => l.restoredCost)).toFixed(2);
  const tender = { accountKind: "ledger", accountId, paymentKind: "cash", amount: totalRefund };
  const effect = {
    ...base,
    revision: stable(history),
    sourceKey,
    saleId: r.saleId,
    lines,
    totalRefund,
    totalRestoredCost,
    taxRefund: "0.00",
    tender,
    originalTender: { ...tender, amount: history.total },
    previousTenderRefunded: history.refunded,
    journals: journals(sourceKey, totalRefund, totalRestoredCost, true),
  };
  return {
    table: "retail_pos_returns",
    effect,
    async save() {
      const data = { ...input, saleId: r.saleId, idempotencyKey: sourceKey };
      const result = await createRetailReturnInTx(tx, { ...data, items });
      if (
        result.replayed ||
        !result.refundAmount.eq(totalRefund) ||
        !result.costValue.eq(totalRestoredCost) ||
        !result.refundTaxAmount.isZero()
      )
        throw Error("Return changed");
      const refunds = await refundRetailPaymentsTx(tx, { ...data, refundAmount: totalRefund, destination: "original" });
      if (refunds.length !== 1 || refunds[0]?.ledgerAccountId !== accountId || !refunds[0].amount.eq(totalRefund))
        throw Error("Tender changed");
      const posted = await postRetailRefundAccountingTx(tx, {
        ...data,
        sourceType: "retail-pos-return",
        sourceId: String(result.returnId),
        idempotencyKey: "retail-pos-return:" + result.returnId,
        refundAmount: totalRefund,
        refundTaxAmount: 0,
        restoredCost: totalRestoredCost,
        refunds,
      });
      if (!posted.costReversed) throw Error("Unverified cost");
      await result.stockValue?.post({
        kind: "return",
        sourceId: result.returnId,
        description: "Retail return #" + result.returnId,
        actor: { userId: actor.employeeId, username: "hmd-connector" },
        alreadyDebited: result.costValue,
      });
      await verify(db, c, r.locationId, effect, posted.voucherId);
      return result.returnId;
    },
  };
});
export const retailModules: RemainingBinding<unknown>[] = [sale, refund];

async function planRefundLines(db: PoolClient, c: number, r: Refund, accountId: number) {
  const original = await one<{ amount: string }>(
    db,
    `select p.amount from retail_pos_sales s join retail_pos_payments p on p.company_id=s.company_id and p.sale_id=s.id
 join vouchers v on v.company_id=s.company_id and v.id=s.accounting_voucher_id and v.deleted_at is null
 where s.company_id=$1 and s.id=$2 and s.location_id=$3 and s.shift_id=$4 and s.status='completed' and s.tax_amount=0 and s.discount_total=0 and p.amount=s.total_amount and p.ledger_account_id=$5 and p.method='cash' and p.payment_type='payment'
 and not exists(select from retail_pos_returns where company_id=$1 and sale_id=$2) for update of s,p`,
    [c, r.saleId, r.locationId, r.shiftId, accountId]
  );
  const history = await loadRetailSaleHistory(c, r.saleId);
  if (!history || history.currency !== "USD" || history.refunded !== "0.00" || history.total !== exact(original.amount))
    return null;
  const items = r.items.map((i) => ({ saleItemId: i.saleItemId, quantity: units(i.quantity), restock: true }));
  const lines = [];
  for (const { saleItemId, quantity } of items) {
    const line = history.lines.find((l) => l.saleItemId === saleItemId);
    if (!line || !new Decimal(line.soldQuantity).eq(quantity) || line.returnedQuantity !== "0.000") return null;
    const beforeQuantity = exact((await stock(db, c, r.locationId, line.variantId)).quantity, 3);
    lines.push({
      saleItemId,
      variantId: line.variantId,
      quantity: line.soldQuantity,
      soldQuantity: line.soldQuantity,
      previouslyReturned: line.returnedQuantity,
      originalPaid: line.paidAmount,
      previouslyRefunded: line.refundedAmount,
      originalCost: line.cost,
      previouslyReturnedCost: line.returnedCost,
      refundAmount: line.paidAmount,
      restoredCost: line.cost,
      beforeQuantity,
      afterQuantity: new Decimal(beforeQuantity).plus(quantity).toFixed(3),
    });
  }
  return { lines, items, history };
}
