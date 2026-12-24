/**
 * Customer invoice memos, held pre-invoice charges and the historical order
 * list find a charge's voucher through indexes instead of comparing every
 * company voucher with every charge. The rules are restated here over the raw
 * rows, and each read must agree with them for every order.
 */
import { sql } from "drizzle-orm";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { defined } from "@shared/defined";
import type { FactoryNetPositionAsOf } from "@shared/factoryNetPositionAsOf";
import { db } from "../server/db";
import { customerMemoRows } from "../server/services/accounting/balances/unpostedMemoCustomerMemoRows";
import { loadHeldChargeSnapshot } from "../server/services/factory/heldUnfinalizedCustomerCharges";
import { voucherKnownBy } from "../server/services/factory/netpositionhistoricalpipeline/netPositionHistoricalOtw";
import { withRolledBackPool } from "./helpers/routedPoolClient";

interface OrderRow {
  id: number;
  customer_id: number;
  invoice_number: string | null;
  grand_total: string;
  day: string;
  created: string;
}
interface VoucherRow {
  id: number;
  company_id: number;
  voucher_number: string;
  original_voucher_number: string | null;
  optional: boolean;
  booked: string;
  created: string;
  deleted: string | null;
}
type ChargeRow = { id: number; order_id: number; amount: string; voucher_id: number | null };
type EntryRow = { voucher_id: number; customer_id: number; net: string };
let sequence = 0;

const cutoff = (asOf: string): FactoryNetPositionAsOf => ({
  asOf,
  businessToday: "2026-01-31",
  timeZone: "UTC",
  isHistorical: true,
  historyBasis: "known-at-cutoff",
});

/** One factory company whose charges were posted every way the reads know, plus near misses. */
async function chargedOrders(client: PoolClient) {
  const tag = `CV${process.pid}${Date.now().toString(36)}${++sequence}`.toUpperCase().slice(-12);
  const companies = (
    await client.query<{ id: number }>(
      `INSERT INTO companies (code, name, company_type, base_currency)
       SELECT $1::text || n, $1::text || n, 'factory', 'USD' FROM generate_series(1, 2) n RETURNING id`,
      [tag]
    )
  ).rows.map((row) => row.id);
  const companyId = companies[0];
  const customers = (
    await client.query<{ id: number }>(
      `INSERT INTO customers (company_id, code, legal_name) SELECT $1, $2::text || n, 'Customer ' || n
         FROM generate_series(1, 3) n RETURNING id`,
      [companyId, tag]
    )
  ).rows.map((row) => row.id);
  await client.query("SET LOCAL session_replication_role = replica");
  await client.query(
    `WITH o AS (
       INSERT INTO customer_orders (company_id, customer_id, order_date, status, invoice_number, grand_total, created_at, finalized_at)
       SELECT $1, ($2::int[])[1 + n % 3], DATE '2025-02-01' + n, 'FINALIZED', CASE WHEN n % 10 <> 9 THEN $3::text || 'I' || n END,
              100 + n, DATE '2025-02-01' + n, DATE '2025-02-02' + n
         FROM generate_series(1, 60) n RETURNING id
     )
     INSERT INTO customer_order_charges (order_id, name, amount)
     SELECT o.id, 'Freight ' || c, 10 * c + o.id % 7 FROM o, generate_series(1, 2) c`,
    [companyId, customers, tag]
  );
  // Case k decides how (and whether) the voucher really is the charge's.
  await client.query(
    `WITH c AS (
       SELECT ch.id, ch.amount, o.id AS order_id, o.customer_id, o.invoice_number, o.order_date,
              row_number() OVER (ORDER BY ch.id) AS n, row_number() OVER (ORDER BY ch.id) % 12 AS k
         FROM customer_order_charges ch JOIN customer_orders o ON o.id = ch.order_id WHERE o.company_id = $1
     ), numbered AS (
       SELECT c.*, CASE WHEN k IN (3, 4, 5) THEN 'CHARGE-' || COALESCE(invoice_number, 'NONE') || '-' || id || '-' || n
                        WHEN k = 6 THEN $3::text || 'LINKED' || n
                        ELSE 'CHARGE-PRE-' || order_id || '-' || id END AS number
         FROM c WHERE k <> 0
     ), v AS (
       INSERT INTO vouchers (company_id, voucher_number, original_voucher_number, voucher_type, voucher_date, effective_date,
                             total_amount, optional, deleted_at, created_at)
       SELECT CASE WHEN k = 8 THEN $2 ELSE $1 END, number || CASE WHEN k IN (2, 5) THEN '~DEL' || n ELSE '' END,
              CASE WHEN k IN (2, 5) THEN number END, 'Journal', order_date, CASE WHEN n % 4 = 0 THEN order_date + 60 END, amount,
              k = 7, CASE WHEN k IN (2, 5) THEN DATE '2025-06-01' + (n % 90)::int WHEN k = 9 THEN order_date + 1 END, order_date
         FROM numbered RETURNING id, COALESCE(original_voucher_number, voucher_number) AS number
     ), entries AS (
       INSERT INTO voucher_entries (voucher_id, company_id, customer_id, debit_amount, credit_amount, created_at)
       SELECT v.id, $1, CASE WHEN k = 10 THEN ($4::int[])[1 + customer_id % 3] ELSE customer_id END,
              CASE WHEN k = 11 THEN amount + 5 ELSE amount + CASE WHEN side = 2 THEN 0.004 ELSE 0 END END, 0, order_date
         FROM numbered JOIN v USING (number), generate_series(1, 2) side RETURNING id
     )
     UPDATE customer_order_charges ch SET voucher_id = v.id FROM numbered JOIN v USING (number)
      WHERE ch.id = numbered.id AND k IN (4, 6)`,
    [companyId, companies[1], tag, customers]
  );
  // Invoices that are in the ledger, or were until after a cutoff.
  await client.query(
    `INSERT INTO vouchers (company_id, voucher_number, original_voucher_number, voucher_type, voucher_date, total_amount, deleted_at, created_at)
     SELECT $1, 'INV-GL-' || $1::int || '-' || id || CASE WHEN id % 6 = 0 THEN '~DEL' || id ELSE '' END,
            CASE WHEN id % 6 = 0 THEN 'INV-GL-' || $1::int || '-' || id END, 'Journal', order_date, grand_total,
            CASE WHEN id % 6 = 0 THEN DATE '2025-07-01' END, order_date
       FROM customer_orders WHERE company_id = $1 AND id % 3 = 0`,
    [companyId]
  );
  await client.query("SET LOCAL session_replication_role = origin");
  return {
    companyId,
    customers,
    orders: (
      await client.query<OrderRow>(
        `SELECT id, customer_id, invoice_number, grand_total::text, COALESCE(finalized_at, created_at)::date::text AS day,
              GREATEST(created_at, finalized_at)::date::text AS created
         FROM customer_orders WHERE company_id = $1 ORDER BY id`,
        [companyId]
      )
    ).rows,
    charges: (
      await client.query<ChargeRow>(
        `SELECT ch.id, ch.order_id, ch.amount::text, ch.voucher_id FROM customer_order_charges ch
         JOIN customer_orders o ON o.id = ch.order_id WHERE o.company_id = $1`,
        [companyId]
      )
    ).rows,
    vouchers: (
      await client.query<VoucherRow>(
        `SELECT id, company_id, voucher_number, original_voucher_number, optional,
              COALESCE(effective_date, voucher_date)::text AS booked, created_at::date::text AS created,
              deleted_at::date::text AS deleted
         FROM vouchers WHERE company_id >= $1`,
        [companyId]
      )
    ).rows,
    entries: (
      await client.query<EntryRow>(
        `SELECT voucher_id, customer_id, (COALESCE(debit_amount, 0) - COALESCE(credit_amount, 0))::text AS net
         FROM voucher_entries WHERE company_id = $1`,
        [companyId]
      )
    ).rows,
  };
}
type World = Awaited<ReturnType<typeof chargedOrders>>;

/** The numbers a voucher answers to: its own, and at a cutoff the one it had before it was retired. */
const numbersOf = (voucher: VoucherRow, atCutoff: boolean) =>
  atCutoff && voucher.voucher_number.includes("~DEL")
    ? [voucher.voucher_number, voucher.original_voucher_number ?? ""]
    : [voucher.voucher_number];

function inLedger(world: World, voucher: VoucherRow, asOf: string | null, atCutoff: boolean): boolean {
  if (voucher.company_id !== world.companyId || voucher.optional) return false;
  if (asOf && voucher.booked > asOf) return false;
  if (!atCutoff || !asOf) return voucher.deleted === null;
  return voucher.created <= asOf && (voucher.deleted === null || voucher.deleted > asOf);
}

function isChargeVoucher(world: World, voucher: VoucherRow, charge: ChargeRow, order: OrderRow, atCutoff: boolean) {
  if (charge.voucher_id !== null) return voucher.id === charge.voucher_id;
  const named = numbersOf(voucher, atCutoff).some(
    (number) =>
      number === `CHARGE-PRE-${order.id}-${charge.id}` ||
      (order.invoice_number !== null && number.startsWith(`CHARGE-${order.invoice_number}-${charge.id}-`))
  );
  return (
    named &&
    world.entries.some(
      (entry) =>
        entry.voucher_id === voucher.id &&
        entry.customer_id === order.customer_id &&
        Math.abs(Number(entry.net) - Number(charge.amount)) < 0.005
    )
  );
}

/** Each unposted invoice less the charges already posted, one voucher at a time. */
function expectedInvoiceMemos(world: World, asOf: string | null, atCutoff: boolean) {
  const live = world.vouchers.filter((voucher) => inLedger(world, voucher, asOf, atCutoff));
  return world.orders
    .filter((order) => !asOf || order.day <= asOf)
    .filter((order) => {
      const invoice = `INV-GL-${world.companyId}-${order.id}`;
      return !live.some((voucher) => numbersOf(voucher, atCutoff).includes(invoice));
    })
    .map((order) => {
      let native = Number(order.grand_total);
      for (const charge of world.charges.filter((row) => row.order_id === order.id)) {
        const posted = live.filter((voucher) => isChargeVoucher(world, voucher, charge, order, atCutoff));
        native -= posted.length * Number(charge.amount);
      }
      return [order.id, Number(native.toFixed(2))];
    });
}

describe("finding a customer charge's voucher", () => {
  it("nets posted charges out of the invoice memo by the same rules, live, dated and at a past cutoff", () =>
    withRolledBackPool(async (client) => {
      const world = await chargedOrders(client);
      const { companyId, customers: ids } = world;
      const reads = [
        { asOf: null, knownAt: undefined },
        { asOf: "2025-03-20", knownAt: undefined },
        { asOf: "2025-04-30", knownAt: cutoff("2025-04-30") },
        { asOf: "2025-07-10", knownAt: cutoff("2025-07-10") },
      ];
      for (const read of reads) {
        const rows = await customerMemoRows(db, { companyId, kind: "customer", ids, ...read });
        const actual = rows
          .filter((row) => row.source === "factoryInvoice")
          .map((row) => [row.source_id, Number(row.native)])
          .sort((a, b) => a[0] - b[0]);
        const expected = expectedInvoiceMemos(world, read.asOf, !!read.knownAt);
        expect(actual).toEqual(expected);
        // Some invoices keep their full total and some do not, or the read proves nothing.
        const full = new Map(world.orders.map((order) => [order.id, Number(order.grand_total)]));
        expect(expected.some(([id, native]) => native === full.get(id))).toBe(true);
        expect(expected.some(([id, native]) => native !== full.get(id))).toBe(true);
      }
    }));

  it("knows which invoices and charges were in the ledger by a cutoff, retired vouchers included", () =>
    withRolledBackPool(async (client) => {
      const world = await chargedOrders(client);
      for (const asOf of ["2025-03-15", "2025-06-20", "2025-07-10"]) {
        const known = world.vouchers.filter(
          (voucher) =>
            voucher.company_id === world.companyId &&
            voucher.created <= asOf &&
            (voucher.deleted === null || voucher.deleted > asOf)
        );
        const rows = (
          await db.execute<{ id: number; invoiced: boolean; charge: number; posted: boolean }>(sql`
            SELECT o.id, ch.id AS charge,
                   ${voucherKnownBy(world.companyId, cutoff(asOf), sql`'INV-GL-' || o.company_id::text || '-' || o.id::text`)} AS invoiced,
                   ${voucherKnownBy(world.companyId, cutoff(asOf), sql`'CHARGE-PRE-' || o.id::text || '-' || ch.id::text`)} AS posted
              FROM customer_orders o JOIN customer_order_charges ch ON ch.order_id = o.id
             WHERE o.company_id = ${world.companyId} ORDER BY ch.id`)
        ).rows;
        const isKnown = (number: string) => known.some((voucher) => numbersOf(voucher, true).includes(number));
        expect(rows).toEqual(
          rows.map((row) => ({
            ...row,
            invoiced: isKnown(`INV-GL-${world.companyId}-${row.id}`),
            posted: isKnown(`CHARGE-PRE-${row.id}-${row.charge}`),
          }))
        );
        expect(new Set(rows.map((row) => row.posted))).toEqual(new Set([true, false]));
      }
    }));

  it("holds pre-invoice charges of unfinalized orders, and nothing when every order is finalized", () =>
    withRolledBackPool(async (client) => {
      const world = await chargedOrders(client);
      const held = () => loadHeldChargeSnapshot(world.companyId, world.customers);
      const none = await held();
      expect([none.byCustomer.size, none.voucherIds.size]).toEqual([0, 0]);

      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(`UPDATE customer_orders SET status = 'LOADING' WHERE company_id = $1 AND id % 2 = 0`, [
        world.companyId,
      ]);
      const snapshot = await held();
      const expected = new Set<number>();
      for (const charge of world.charges.filter((row) => row.order_id % 2 === 0)) {
        const order = defined(
          world.orders.find((row) => row.id === charge.order_id),
          "order of the charge"
        );
        for (const voucher of world.vouchers) {
          const own =
            voucher.id === charge.voucher_id || voucher.voucher_number === `CHARGE-PRE-${order.id}-${charge.id}`;
          const owed = world.entries.some(
            (entry) => entry.voucher_id === voucher.id && entry.customer_id === order.customer_id
          );
          if (own && owed && inLedger(world, voucher, null, false)) expected.add(voucher.id);
        }
      }
      expect(expected.size).toBeGreaterThan(5);
      expect(snapshot.voucherIds).toEqual(expected);
    }));
});
