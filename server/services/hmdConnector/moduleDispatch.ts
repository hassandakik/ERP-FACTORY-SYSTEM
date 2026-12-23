import { commercialModules } from "./moduleCommercial";
import { postingDay, ledger, pair, journal } from "./modulePosting";
import { generateDispatchInvoiceTx } from "../../routes/factory/dispatch-batches/generateDispatchInvoiceTx";
import { factoryInvoiceVoucherNumber } from "../accounting/perpetualInventory/factoryInvoice";
import type { PoolClient } from "pg";
import Decimal from "decimal.js";
import type { FactoryBinding } from "hmd-system-connector/factory";
import { exact, factoryAdmin, lookup, mutation, one, scoped } from "./moduleSupport";
import { bonus } from "./moduleFactory";
import { connectorTransaction } from "./connectorTransaction";
import {
  payingAccountTx,
  postTargetBonusPaymentsInTransaction,
} from "../factory/target-bonus-payment/targetBonusPaymentService";
import { hasLegacyPayrollCollisionTx } from "../factory/target-bonus-payment/targetBonusPaymentServiceHelpers";
type Batch = { batchId: number };
async function load(db: PoolClient, c: number, { batchId }: Batch) {
  const args = [c, batchId];
  const batch = await one<{ customerId: number; status: string; currency: string; version: string }>(
    db,
    `select b.customer_id "customerId",b.status,b.currency,b.xmin::text version from customer_dispatch_batches b join customers u on u.id=b.customer_id and u.company_id=b.company_id where b.company_id=$1 and b.id=$2 for update of b`,
    args
  );
  const rides = (
    await db.query<{ rideId: number; status: string }>(
      `select id "rideId",status from customer_dispatch_truck_rides where company_id=$1 and batch_id=$2 order by id limit 31 for update`,
      args
    )
  ).rows;
  const scans = (
    await db.query<{
      rideId: number;
      baleId: number;
      productId: number;
      weightKg: string;
      cost: string;
      amount: string;
      valid: boolean;
    }>(
      `select s.truck_ride_id "rideId",s.bale_id "baleId",b.product_id "productId",s.weight_kg "weightKg",b.total_cost cost,s.amount,b.reference_number=s.bale_reference and b.weight_kg=s.weight_kg and b.deleted_at is null as valid
 from customer_dispatch_bale_scans s left join factory_bales b on b.company_id=s.company_id and b.id=s.bale_id
 where s.company_id=$1 and s.batch_id=$2 and s.removed_at is null order by s.id limit 101 for update of s`,
      args
    )
  ).rows;
  if (
    rides.length > 30 ||
    scans.length > 100 ||
    scans.some((s) => !s.valid || !rides.some((r) => r.rideId === s.rideId)) ||
    new Set(scans.map((s) => s.baleId)).size !== scans.length
  )
    throw Error("Invalid dispatch scans");
  const dispatch = scoped(
    c,
    {
      batchId,
      customerId: batch.customerId,
      status: batch.status,
      rides: rides.map((r) => ({ ...r, baleIds: scans.filter((s) => s.rideId === r.rideId).map((s) => s.baleId) })),
    },
    [batchId, batch, rides, scans]
  );
  return { dispatch, scans, currency: batch.currency };
}
async function invoice(db: PoolClient, c: number, r: Batch) {
  const { dispatch, scans, currency } = await load(db, c, r);
  if (
    currency !== "USD" ||
    !scans.length ||
    dispatch.rides.some((ride) => ride.status !== "DISPATCHED" || !ride.baleIds.length) ||
    ["INVOICED", "CANCELLED"].includes(dispatch.status)
  )
    throw Error("Unsupported invoice");
  const lines = scans.map(({ baleId, productId, weightKg, cost, amount }) => ({
    baleId,
    productId,
    weightKg: exact(weightKg, 3),
    amount: exact(amount),
    cost: exact(cost),
  }));
  return {
    companyId: c,
    revision: dispatch.revision,
    batchId: r.batchId,
    customerId: dispatch.customerId,
    currency,
    lines,
    total: Decimal.sum(...lines.map((l) => l.amount)).toFixed(2),
    totalCost: Decimal.sum(...lines.map((l) => l.cost)).toFixed(2),
  };
}
const closeRide = mutation("dispatch_ride", factoryAdmin, async (db, c, r: Batch & { rideId: number }) => {
  const { dispatch } = await load(db, c, r);
  const ride = dispatch.rides.find((row) => row.rideId === r.rideId);
  if (!["DRAFT", "LOADING"].includes(dispatch.status) || ride?.status !== "LOADING" || !ride.baleIds.length)
    return null;
  return {
    table: "customer_dispatch_truck_rides",
    effect: {
      companyId: c,
      revision: dispatch.revision,
      sourceKey: "dispatch-ride:" + c + ":" + r.rideId + ":" + dispatch.revision,
      batchId: r.batchId,
      rideId: r.rideId,
      before: "LOADING",
      after: "DISPATCHED",
      baleIds: ride.baleIds,
    },
    async save() {
      await one(
        db,
        "update customer_dispatch_truck_rides set status='DISPATCHED',dispatched_at=now(),updated_at=now() where company_id=$1 and batch_id=$2 and id=$3 and status='LOADING' returning id",
        [c, r.batchId, r.rideId]
      );
      const after = (await load(db, c, r)).dispatch.rides.find((x) => x.rideId === r.rideId);
      if (after?.status !== "DISPATCHED" || after.baleIds.join() !== ride.baleIds.join()) throw Error("Ride changed");
      return r.rideId;
    },
  };
});
type Pay = {
  workerId: number;
  productionDate: string;
  paymentDate: string;
  reviewId: number;
  cashAccountId: number;
  expectedAmount: string;
};
const pay = mutation("bonus_pay", factoryAdmin, async (db, c, r: Pay, actor) => {
  const tx = connectorTransaction(db);
  await db.query("select pg_advisory_xact_lock(84023,$1)", [c]);
  const { workerId, productionDate, paymentDate, reviewId, cashAccountId } = r;
  const b = await bonus(db, c, { workerId, date: productionDate });
  if (
    b.status !== "approved" ||
    b.reviewId !== reviewId ||
    b.amount !== exact(r.expectedAmount) ||
    paymentDate < productionDate ||
    (await hasLegacyPayrollCollisionTx(tx, c, productionDate, workerId))
  )
    return null;
  await payingAccountTx(tx, c, cashAccountId);
  const { id: expenseAccountId } = await one<{ id: number }>(
    db,
    `select id from ledger_accounts where company_id=$1 and active and deleted_at is null and code='FACTORY_PRODUCTION_BONUS_EXPENSE' and account_type in ('Expense','Indirect Expense','Direct Expense') and sub_type is distinct from 'Group' for share`,
    [c]
  );
  const sourceKey = "factory-target-bonus-review:" + c + ":" + reviewId + ":paid";
  const journals = [
    { voucherKey: sourceKey, accountId: expenseAccountId, side: "debit", amount: b.amount },
    { voucherKey: sourceKey, accountId: cashAccountId, side: "credit", amount: b.amount },
  ];
  return {
    table: "factory_target_bonus_payments",
    effect: {
      companyId: c,
      revision: b.revision,
      sourceKey,
      workerId,
      productionDate,
      paymentDate,
      reviewId,
      cashAccountId,
      expenseAccountId,
      currency: "USD",
      amount: b.amount,
      before: "approved",
      after: "paid",
      payrollConflict: false,
      journals,
    },
    async save() {
      const posted = await postTargetBonusPaymentsInTransaction(
        tx,
        c,
        {
          cashAccountId,
          paymentDate,
          currency: "USD",
          confirm: true,
          selections: [{ date: productionDate, workerId, expectedAmount: b.amount }],
        },
        { userId: actor.employeeId, username: "hmd-connector" }
      );
      const p = posted.results[0];
      if (!p || p.replayed || p.reviewId !== reviewId || exact(p.amount) !== b.amount) throw Error("Payment changed");
      await one(
        db,
        `select voucher_id from voucher_entries where company_id=$1 and voucher_id=$2 group by voucher_id having count(*)=2 and count(*) filter(where ledger_account_id=$3 and debit_amount=$5 and coalesce(credit_amount,0)=0)=1 and count(*) filter(where ledger_account_id=$4 and credit_amount=$5 and coalesce(debit_amount,0)=0)=1`,
        [c, p.voucherId, expenseAccountId, cashAccountId, b.amount]
      );
      return p.paymentId;
    },
  };
});
const generate = mutation("invoice_generate", factoryAdmin, async (db, c, r: Batch & { date: string }) => {
  const { batchId, date } = r;
  if ((await postingDay(db, c)) !== date) return null;
  // This path deliberately excludes proformas and combined/financial trips.
  const customer = await one<{ account: number }>(
    db,
    `select u.ledger_account_id account from customer_dispatch_batches b join customers u on u.company_id=b.company_id and u.id=b.customer_id join ledger_accounts a on a.company_id=u.company_id and a.id=u.ledger_account_id and a.active and a.deleted_at is null
 where b.company_id=$1 and b.id=$2 and u.active and u.deleted_at is null and b.proforma_id is null and b.final_order_id is null and b.cancelled_at is null and b.currency='USD' and current_date=$3::date for update of b,u`,
    [c, batchId, date]
  );
  const { dispatch } = await load(db, c, r);
  const preview = await invoice(db, c, r);
  const ids = preview.lines.map((l) => l.baleId);
  const available = await db.query(
    `select b.id from factory_bales b join locations l on l.id=b.erp_location_id and l.company_id=b.company_id and l.active and l.deleted_at is null
 where b.company_id=$1 and b.id=any($2::int[]) and b.status='RESERVED_FOR_DISPATCH' and b.total_cost>0 and not exists(select from customer_order_bales o where o.bale_id=b.id)
 and exists(select from customer_dispatch_bale_scans s where s.company_id=b.company_id and s.batch_id=$3 and s.bale_id=b.id and s.removed_at is null and s.price_used>0 and s.amount>0 and s.article_code=b.article_code)
 order by b.id for update of b`,
    [c, ids, batchId]
  );
  if (available.rowCount !== ids.length) return null;
  const sourceKey = "dispatch-invoice:" + c + ":" + batchId;
  const journals = [
    ...pair(sourceKey, customer.account, await ledger(db, c, "FACTORY_BALE_SALES_INCOME"), preview.total),
    ...pair(sourceKey, await ledger(db, c, "COGS"), await ledger(db, c, "FACTORY_FINISHED_GOODS"), preview.totalCost),
  ];
  return {
    table: "customer_orders",
    effect: {
      ...preview,
      date,
      sourceKey,
      rides: dispatch.rides,
      customerDebit: preview.total,
      batchAfter: "INVOICED",
      balesAfter: "SOLD",
      journals,
    },
    async save() {
      const result = await generateDispatchInvoiceTx(connectorTransaction(db), c, batchId, date, () => date);
      const orderId = Number(result.orderId);
      if (result.grandTotal !== preview.total || result.totalBales !== ids.length)
        throw Error("Dispatch total changed");
      const posted = await one<{ id: number }>(
        db,
        `select v.id from vouchers v join customer_dispatch_batches b on b.company_id=v.company_id and b.id=$2 and b.final_order_id=$3 and b.status='INVOICED'
 join customer_balances cb on cb.company_id=b.company_id and cb.customer_id=b.customer_id and cb.reference_type='INVOICE' and cb.reference_id=$3 and cb.debit_amount=$4 where v.company_id=$1 and v.voucher_number=$5 and v.deleted_at is null`,
        [c, batchId, orderId, preview.total, factoryInvoiceVoucherNumber(c, orderId)]
      );
      await journal(db, c, posted.id, date, journals);
      await one(
        db,
        `select count(*) from factory_bales b join customer_order_bales o on o.bale_id=b.id and o.order_id=$3 where b.company_id=$1 and b.id=any($2::int[]) and b.status='SOLD' having count(distinct b.id)=$4`,
        [c, ids, orderId, ids.length]
      );
      return orderId;
    },
  };
});
export const dispatchModules: FactoryBinding<unknown>[] = [
  ...commercialModules,
  lookup("dispatch_read", factoryAdmin, async (db, c, r: Batch) => (await load(db, c, r)).dispatch),
  lookup("invoice_preview_read", factoryAdmin, invoice),
  closeRide,
  pay,
  generate,
];
