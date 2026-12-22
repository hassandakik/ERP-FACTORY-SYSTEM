import { checkedPayments, allocation, type Tender } from "./retailTenders";
import { loadRetailSettings } from "../retail/retailSettings";
import { listActiveRetailPromotions } from "../retail/retail-promotions/retailPromotions";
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
  reason: string;
  overrides?: { variantId: number; unitPrice: string }[];
  payments?: Tender[];
  paymentAccountKind: "ledger" | "bank";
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
 for update of s,a`,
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
  async function journals(
    voucherKey: string,
    parts: Tender[],
    { total, cost, tax, refund = false }: { total: string; cost: string; tax: string; refund?: boolean }
  ) {
    const line = (id: number, debit: boolean, amount: string, accountKind = "ledger") => ({
      voucherKey,
      accountKind,
      accountId: id,
      side: debit !== refund ? "debit" : "credit",
      amount,
    });
    const entries = [
      ...parts.map((t) => line(t.accountId, true, t.amount, t.accountKind)),
      line(accounts.revenueAccountId, false, new Decimal(total).minus(tax).toFixed(2)),
      line(accounts.cogsAccountId, true, cost),
      line(accounts.inventoryAccountId, false, cost),
    ];
    if (new Decimal(tax).isZero()) return { journals: entries };
    const { id } = await one<{ id: number }>(
      db,
      "select tax_payable_ledger_account_id id from retail_accounting_settings where company_id=$1 and location_id=$2 and tax_payable_ledger_account_id is not null",
      [c, r.locationId]
    );
    return { journals: [...entries, line(id, false, tax)], taxAccountId: id };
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
type Journal = Awaited<ReturnType<Awaited<ReturnType<typeof checkout>>["journals"]>>["journals"];
async function verify(
  db: PoolClient,
  c: number,
  location: number,
  { lines, journals }: { lines: { variantId: number; afterQuantity: string }[]; journals: Journal },
  id: number | null
) {
  if (!id) throw Error("Missing posted voucher");
  const entries = await db.query<{
    bank_account_id: number | null;
    ledger_account_id: number | null;
    debit_amount: string;
    credit_amount: string;
  }>(
    `select bank_account_id,ledger_account_id,coalesce(debit_amount,0) debit_amount,coalesce(credit_amount,0) credit_amount from voucher_entries e join vouchers v on v.id=e.voucher_id and v.company_id=e.company_id where e.company_id=$1 and e.voucher_id=$2 and v.deleted_at is null and v.currency='USD'`,
    [c, id]
  );
  if (
    entries.rows.length !== journals.length ||
    journals.some(
      (j) =>
        !entries.rows.some(
          (row) =>
            (j.accountKind === "bank" ? row.bank_account_id : row.ledger_account_id) === j.accountId &&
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
function saleItems(r: Sale) {
  return r.items.map((i) => {
    const override = r.overrides?.find((o) => o.variantId === i.variantId);
    return {
      variantId: i.variantId,
      quantity: units(i.quantity),
      ...(override ? { priceOverride: Number(override.unitPrice), discountReason: r.reason } : {}),
    };
  });
}
function saleTenders(r: Sale, total: string): Tender[] {
  return (
    r.payments ?? [
      {
        accountKind: r.paymentAccountKind,
        accountId: r.paymentAccountId,
        paymentKind: r.paymentAccountKind === "bank" ? "bank" : "cash",
        amount: total,
      },
    ]
  );
}
const sale = mutation("retail_sale_post", cashier, async (db, c, r: Sale, actor) => {
  const { input, tx, base, accountId, journals } = await checkout(db, c, actor.employeeId, r);
  const sourceKey = "retail_sale_post:" + c + ":" + r.clientReference;
  const quote = await priceSale(db, c, r, tx);
  if (!quote) return null;
  const { items, settings, promotions, priced, pricing, lines } = quote;
  const total = new Decimal(priced.totalAmount).toFixed(2),
    totalCost = Decimal.sum(...lines.map((l) => l.cost)).toFixed(2),
    tax = new Decimal(priced.taxAmount).toFixed(2);
  const parts = saleTenders(r, total);
  const payments = await checkedPayments(db, c, accountId, parts, total);
  const effect = {
    ...base,
    revision: digest([base, lines, parts, pricing, settings]),
    sourceKey,
    lines,
    pricing,
    subtotal: Decimal.sum(...lines.map((x) => x.gross)).toFixed(2),
    discount: Decimal.sum(...lines.map((x) => x.discount)).toFixed(2),
    total,
    totalCost,
    tax,
    tender: parts[0],
    ...(r.payments ? { tenders: parts } : {}),
    stockOverride: false,
    ...(await journals(sourceKey, parts, { total, cost: totalCost, tax })),
  };
  return {
    table: "retail_pos_sales",
    effect,
    async save() {
      const posted = await createRetailSaleInTx(
        tx,
        {
          ...input,
          items,
          idempotencyKey: sourceKey,
          canSellNegativeStock: false,
          payments,
          settings,
          promotions,
        },
        async (_id, actual) => {
          if (digest(actual) !== digest(priced)) throw Error("Price changed");
        }
      );
      if (posted.replayed) throw Error("Existing sale");
      const header = await one<{ voucher: number }>(
        db,
        `select s.accounting_voucher_id voucher from retail_pos_sales s where s.company_id=$1 and s.id=$2 and s.total_amount=$3 and s.status='completed' and s.tax_amount=$4 and s.shift_id=$5`,
        [c, posted.saleId, total, tax, r.shiftId]
      );
      await verifyPayments(db, c, posted.saleId, r.shiftId, parts);
      await verify(db, c, r.locationId, effect, header.voucher);
      return posted.saleId;
    },
  };
});
const refund = mutation("retail_return", cashier, async (db, c, r: Refund, actor) => {
  const { input, tx, base, accountId, journals } = await checkout(db, c, actor.employeeId, r);
  const result = await planRefundLines(db, c, r);
  if (!result) return null;
  const { lines, items, history, taxRefund } = result;
  const sourceKey = "retail-return:" + c + ":" + r.saleId + ":" + r.clientReference;
  const totalRefund = Decimal.sum(...lines.map((l) => l.refundAmount)).toFixed(2),
    totalRestoredCost = Decimal.sum(...lines.map((l) => l.restoredCost)).toFixed(2);
  const { tenders, originalTenders } = await allocation(db, c, r, { cash: accountId, history, total: totalRefund });
  const effect = {
    ...base,
    revision: stable(history),
    sourceKey,
    saleId: r.saleId,
    lines,
    totalRefund,
    totalRestoredCost,
    taxRefund,
    tender: tenders[0],
    tenders,
    originalTenders,
    originalTender: originalTenders[0],
    previousTenderRefunded: history.refunded,
    ...(await journals(sourceKey, tenders, {
      total: totalRefund,
      cost: totalRestoredCost,
      tax: taxRefund,
      refund: true,
    })),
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
        !result.refundTaxAmount.eq(taxRefund)
      )
        throw Error("Return changed");
      const refunds = await refundRetailPaymentsTx(tx, { ...data, refundAmount: totalRefund, destination: "original" });
      verifyRefundTenders(refunds, tenders);
      const posted = await postRetailRefundAccountingTx(tx, {
        ...data,
        sourceType: "retail-pos-return",
        sourceId: String(result.returnId),
        idempotencyKey: "retail-pos-return:" + result.returnId,
        refundAmount: totalRefund,
        refundTaxAmount: taxRefund,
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

async function planRefundLines(db: PoolClient, c: number, r: Refund) {
  const original = await one<{ amount: string }>(
    db,
    `select s.total_amount amount from retail_pos_sales s join vouchers v on v.company_id=s.company_id and v.id=s.accounting_voucher_id and v.deleted_at is null where s.company_id=$1 and s.id=$2 and s.location_id=$3 and s.shift_id=$4 and s.status='completed' for update of s`,
    [c, r.saleId, r.locationId, r.shiftId]
  );
  const history = await loadRetailSaleHistory(c, r.saleId);
  if (!history || history.currency !== "USD" || history.total !== exact(original.amount)) return null;
  let tax = new Decimal(0);
  const items = r.items.map((i) => ({ saleItemId: i.saleItemId, quantity: units(i.quantity), restock: true }));
  const lines = [];
  for (const { saleItemId, quantity } of items) {
    const line = history.lines.find((l) => l.saleItemId === saleItemId);
    if (!line || new Decimal(line.returnedQuantity).plus(quantity).gt(line.soldQuantity)) return null;
    const originalLine = await one<{ tax_amount: string }>(
      db,
      "select tax_amount from retail_pos_sale_items where company_id=$1 and sale_id=$2 and id=$3 for update",
      [c, r.saleId, saleItemId]
    );
    tax = tax.plus(new Decimal(originalLine.tax_amount).times(quantity).div(line.soldQuantity));
    const portion = (amount: string, prior: string) =>
      new Decimal(amount)
        .times(new Decimal(line.returnedQuantity).plus(quantity))
        .div(line.soldQuantity)
        .toDecimalPlaces(2)
        .minus(prior)
        .toFixed(2);
    const beforeQuantity = exact((await stock(db, c, r.locationId, line.variantId)).quantity, 3);
    lines.push({
      saleItemId,
      variantId: line.variantId,
      quantity: quantity.toFixed(3),
      soldQuantity: line.soldQuantity,
      previouslyReturned: line.returnedQuantity,
      originalPaid: line.paidAmount,
      previouslyRefunded: line.refundedAmount,
      originalCost: line.cost,
      previouslyReturnedCost: line.returnedCost,
      refundAmount: portion(line.paidAmount, line.refundedAmount),
      restoredCost: portion(line.cost, line.returnedCost),
      beforeQuantity,
      afterQuantity: new Decimal(beforeQuantity).plus(quantity).toFixed(3),
    });
  }
  return { lines, items, history, taxRefund: exact(tax.toString()) };
}

async function priceSale(db: PoolClient, c: number, r: Sale, tx: ReturnType<typeof connectorTransaction>) {
  const items = saleItems(r);
  const settings = await loadRetailSettings(c, tx),
    promotions = await listActiveRetailPromotions(c, new Date(), tx);
  const { priced } = await prepareRetailSalePricing(tx, { companyId: c, items, settings, promotions });
  const pricing = [];
  const lines = [];
  for (const { variantId, quantity } of items) {
    const row = await stock(db, c, r.locationId, variantId);
    const beforeQuantity = exact(row.quantity, 3),
      after = new Decimal(beforeQuantity).minus(quantity);
    if (after.isNegative()) return null;
    const pricedLine = priced.lines.find((x) => x.variantId === variantId);
    if (!pricedLine || !new Decimal(pricedLine.originalUnitPrice).eq(row.selling_price)) return null;
    const unitPrice = exact(row.selling_price),
      gross = new Decimal(unitPrice).times(quantity).toFixed(2),
      net = new Decimal(pricedLine.netLineTotal).toFixed(2),
      discount = new Decimal(gross)
        .minus(net)
        .minus(settings.taxInclusive ? pricedLine.taxAmount : 0)
        .toFixed(2);
    const o = r.overrides?.find((x) => x.variantId === variantId);
    if (o && !matchesOverride(o.unitPrice, quantity, pricedLine, settings.taxInclusive)) return null;
    pricing.push({
      variantId,
      listPrice: unitPrice,
      taxInclusive: settings.taxInclusive,
      discount,
      tax: new Decimal(pricedLine.taxAmount).toFixed(2),
      ...(pricedLine.promotionId ? { promotionId: pricedLine.promotionId } : {}),
      ...(o ? { override: o.unitPrice } : {}),
    });
    lines.push({
      variantId,
      quantity: quantity.toFixed(3),
      beforeQuantity,
      afterQuantity: after.toFixed(3),
      unitPrice,
      gross,
      discount,
      net,
      cost: exact(new Decimal(row.average_cost).times(quantity).toString()),
    });
  }

  return { items, settings, promotions, priced, pricing, lines };
}

async function verifyPayments(db: PoolClient, c: number, saleId: number, shiftId: number, parts: Tender[]) {
  const saved = await db.query(
    "select ledger_account_id,bank_account_id,method,amount from retail_pos_payments where company_id=$1 and sale_id=$2 and shift_id=$3 and payment_type='payment' order by id",
    [c, saleId, shiftId]
  );
  if (
    saved.rows.length !== parts.length ||
    saved.rows.some(
      (row, i) =>
        row.method !== parts[i].paymentKind ||
        (row.bank_account_id ?? row.ledger_account_id) !== parts[i].accountId ||
        !new Decimal(row.amount).eq(parts[i].amount)
    )
  )
    throw Error("Payment changed");
}
function matchesOverride(
  price: Decimal.Value,
  qty: Decimal.Value,
  line: Awaited<ReturnType<typeof prepareRetailSalePricing>>["priced"]["lines"][number],
  inclusive: boolean
) {
  return (
    Boolean(line.priceOverride) && new Decimal(price).times(qty).eq(inclusive ? line.lineTotal : line.netLineTotal)
  );
}

function verifyRefundTenders(refunds: Awaited<ReturnType<typeof refundRetailPaymentsTx>>, tenders: Tender[]) {
  if (
    refunds.length !== tenders.length ||
    refunds.some(
      (x, i) =>
        (x.bankAccountId ?? x.ledgerAccountId) !== tenders[i].accountId ||
        x.method !== tenders[i].paymentKind ||
        !x.amount.eq(tenders[i].amount)
    )
  )
    throw Error("Tender changed");
}
