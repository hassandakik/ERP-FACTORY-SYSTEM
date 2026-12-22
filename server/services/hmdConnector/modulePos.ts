import type { Actor } from "hmd-system-connector/security";
import { prepareMirror } from "./moduleMirror";
import { capturePhase9PosSaleTx, isPhase9LanPrimary } from "../../edge/posOutbox";
import { readFactoryEdgeConfiguration } from "../../edge/edgeRuntimePolicy.mjs";
import { inventoryMoney, inventoryQuantity } from "../../lib/inventoryMath";
import type { PoolClient } from "pg";

import Decimal from "decimal.js";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import { connectorTransaction } from "./connectorTransaction";
import { digest, erpAdmin, exact, mutation, one } from "./moduleSupport";
import { journal, ledger, pair, postingDay } from "./modulePosting";
import { resolvePosSaleContext } from "../pos/resolvePosSaleContext";
import { createPosSaleVoucher } from "../pos/createPosSaleVoucher";
import { createPosSaleItemsAndRelieveStock } from "../pos/createPosSaleItemsAndRelieveStock";
import { postSaleCogsTx } from "../accounting/perpetualInventory/saleCogs";
import { isGoldenCoastPosCompany } from "../pos/goldenCoastPosAccounting";

type Sale = {
  destinationCompanyId?: number;
  offlineSaleId?: string;
  locationId: number;
  shiftId: number;
  paymentAccountId: number;
  paymentAccountKind: string;
  clientReference: string;
  items: { stockItemId: number; quantity: string }[];
};
const sale = mutation("erp_pos_post", erpAdmin, async (db, c, r: Sale, actor) => {
  const prepared = await prepareSale(db, c, r, actor);
  if (!prepared) return null;
  const { tx, effect, day, revenue, cost } = prepared;
  const { locationId, totalCost } = effect;
  return {
    table: "vouchers",
    effect,
    async save() {
      const context = await verifiedSaleContext(c, actor.employeeId, prepared);
      const posted = await createPosSaleVoucher(context, tx);
      if (posted.done || !!posted.lanInvoice !== !!r.offlineSaleId)
        throw Error("Existing sale or changed capture mode");
      const { txVoucher } = posted;
      const { relievedTotal } = await createPosSaleItemsAndRelieveStock({ ...context, txVoucher }, tx);
      if (!relievedTotal.eq(totalCost)) throw Error("Stock value changed");
      const costId = await postSaleCogsTx(tx, {
        companyId: c,
        saleVoucherId: txVoucher.id,
        saleVoucherNumber: txVoucher.voucherNumber,
        voucherDate: day,
        locationId,
        relieved: relievedTotal,
      });
      if (!costId) throw Error("Missing stock journal");
      await journal(db, c, txVoucher.id, day, revenue);
      await journal(db, c, costId, day, cost);
      for (const l of effect.lines)
        await one(
          db,
          `select i.id from inventory i join sales_items s on s.stock_item_id=i.stock_item_id where i.company_id=$1 and i.location_id=$2 and i.stock_item_id=$3 and i.quantity=$4 and s.voucher_id=$5 and s.quantity=$6 and s.total_sales=$7 and s.total_cost=$8`,
          [c, locationId, l.stockItemId, l.afterQuantity, txVoucher.id, l.quantity, l.net, l.cost]
        );
      await prepared.mirror?.save(txVoucher.id);
      if (posted.lanInvoice) {
        if (posted.lanInvoice.siteId !== effect.siteId) throw Error("LAN site changed");
        await capturePhase9PosSaleTx(tx, posted.lanInvoice, {
          companyId: c,
          localVoucherId: txVoucher.id,
          lanInvoiceNumber: posted.lanInvoice.number,
          locationId,
          paymentAccountType: "cash",
          paymentAccountId: r.paymentAccountId,
          actorUserId: actor.employeeId,
          actorUsername: prepared.user.username,
          requestId: prepared.clientSaleId,
          currency: "USD",
          exchangeRate: null,
          voucherDate: day,
          notes: null,
          items: effect.lines.map((l) => ({
            stockItemId: l.stockItemId,
            quantity: inventoryQuantity(l.quantity),
            rate: inventoryMoney(l.unitPrice),
            originalCurrencyRate: null,
          })),
        });
      }
      return txVoucher.id;
    },
  };
});
export const posModules: RemainingBinding<unknown>[] = [sale];

async function saleLines(db: PoolClient, c: number, r: Sale) {
  const { locationId } = r;
  const lines = [];
  for (const { stockItemId, quantity } of r.items) {
    const row = await one<{ quantity: string; average_rate: string; total_value: string; selling_price: string }>(
      db,
      `select i.quantity,i.average_rate,i.total_value,t.selling_price from inventory i join stock_items t on t.id=i.stock_item_id and t.company_id=i.company_id and t.active and t.deleted_at is null where i.company_id=$1 and i.location_id=$2 and i.stock_item_id=$3 for update`,
      [c, locationId, stockItemId]
    );
    const q = new Decimal(quantity),
      after = new Decimal(row.quantity).minus(q),
      rate = new Decimal(row.average_rate);
    if (
      !q.isInteger() ||
      q.gt(1000000) ||
      after.isNegative() ||
      !rate.gt(0) ||
      !rate.times(row.quantity).eq(row.total_value)
    )
      return null;
    const unitPrice = exact(row.selling_price),
      gross = exact(q.times(unitPrice).toString()),
      cost = exact(q.times(rate).toString());
    lines.push({
      stockItemId,
      quantity,
      unitPrice,
      gross,
      discount: "0.00",
      net: gross,
      cost,
      beforeQuantity: exact(row.quantity, 3),
      afterQuantity: after.toFixed(3),
    });
  }
  return lines;
}

async function verifiedSaleContext(
  c: number,
  operatorId: string,
  prepared: NonNullable<Awaited<ReturnType<typeof prepareSale>>>
) {
  const { effect, user, clientSaleId, day } = prepared;
  const { locationId, shiftId, revenueAccountId, total } = effect;
  const accountId = effect.tender.accountId;
  const context = await resolvePosSaleContext(
    {
      currentCompanyId: c,
      userId: operatorId,
      username: user.username,
      userRole: user.role,
      canSellNegativeStock: false,
      sessionCashAccountId: accountId,
      voucherDateFallback: day,
      body: {
        locationId,
        shiftId,
        clientSaleId,
        currency: "USD",
        cashAccountId: accountId,
        paymentAccountType: "cash",
        paymentAccountId: accountId,
        voucherDate: day,
        items: effect.lines.map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantity, rate: l.unitPrice })),
      },
    },
    { isSpCompany: false }
  );
  if (
    context.done ||
    !!context.lanCapture !== !!effect.offlineSaleId ||
    context.accountId !== accountId ||
    context.effectiveShiftId !== shiftId ||
    context.isCreditSale ||
    context.accountType !== "cash" ||
    context.salesAccount.id !== revenueAccountId ||
    new Decimal(context.grandTotal).toFixed(2) !== total
  )
    throw Error("POS scope changed");
  return context;
}

async function prepareSale(db: PoolClient, c: number, r: Sale, actor: Actor) {
  const tx = connectorTransaction(db);
  const { locationId, shiftId, paymentAccountId: accountId } = r;
  if (r.paymentAccountKind !== "ledger" || (await isGoldenCoastPosCompany(tx, c))) return null;
  const day = await postingDay(db, c);
  const user = await one<{ username: string; role: string }>(
    db,
    `select u.username,m.role from users u join user_company_roles m on m.user_id=u.id
 join companies co on co.id=m.company_id and co.base_currency='USD' and co.company_type='erp'
 join locations l on l.company_id=m.company_id and l.id=$3 and l.active and l.deleted_at is null
 join pos_shifts s on s.company_id=m.company_id and s.location_id=l.id and s.id=$4 and s.user_id=u.id and s.status='open' and s.cash_account_id=$5
 join ledger_accounts a on a.id=s.cash_account_id and a.company_id=m.company_id and a.active and a.deleted_at is null and a.account_type='Cash' and coalesce(a.opening_balance_currency,'USD')='USD'
 where m.company_id=$1 and u.id=$2 for update of s`,
    [c, actor.employeeId, locationId, shiftId, accountId]
  );
  const revenueAccountId = await ledger(db, c, "SALES"),
    cogsAccountId = await ledger(db, c, "COGS"),
    inventoryAccountId = await ledger(db, c, "INVENTORY");
  const sourceKey = "erp_pos_post:" + c + ":" + r.clientReference;
  const ids = saleIdentity(r, sourceKey);
  if (!ids) return null;
  const { siteId, clientSaleId } = ids;
  const lines = await saleLines(db, c, r);
  if (!lines) return null;
  const total = Decimal.sum(...lines.map((l) => l.net)).toFixed(2),
    totalCost = Decimal.sum(...lines.map((l) => l.cost)).toFixed(2);
  const tender = { accountKind: "ledger", accountId, paymentKind: "cash", amount: total };
  const revenue = pair(sourceKey, accountId, revenueAccountId, total),
    cost = pair(sourceKey + ":cost", cogsAccountId, inventoryAccountId, totalCost);
  const mirror = await prepareMirror(db, actor, {
    c,
    d: r.destinationCompanyId,
    cash: accountId,
    amount: total,
    day,
    key: sourceKey,
  });
  const effect = {
    ...(mirror ? { mirror: mirror.effect } : {}),
    ...(siteId ? { siteId, offlineSaleId: clientSaleId } : {}),
    companyId: c,
    revision: digest([c, day, lines, tender, mirror?.effect ?? null, siteId, clientSaleId]),
    sourceKey,
    locationId,
    shiftId,
    operatorId: actor.employeeId,
    currency: "USD",
    subtotal: total,
    discount: "0.00",
    tax: "0.00",
    total,
    totalCost,
    tender,
    shiftOpen: true,
    stockOverride: false,
    costVerified: true,
    ordinaryStock: true,
    revenueAccountId,
    cogsAccountId,
    inventoryAccountId,
    journals: [...revenue, ...cost].map((j) => ({ ...j, accountKind: "ledger" })),
    periodRevision: digest([c, day]),
    lines,
  };
  return { tx, mirror, effect, day, user, clientSaleId, revenue, cost };
}

function saleIdentity(r: Sale, sourceKey: string) {
  if (isPhase9LanPrimary() !== !!r.offlineSaleId) return null;
  const siteId = r.offlineSaleId ? readFactoryEdgeConfiguration().siteId : null;
  if (r.offlineSaleId && (!siteId || r.destinationCompanyId)) return null;
  const clientSaleId = r.offlineSaleId ?? digest(sourceKey).slice(0, 36);

  return { siteId, clientSaleId };
}
