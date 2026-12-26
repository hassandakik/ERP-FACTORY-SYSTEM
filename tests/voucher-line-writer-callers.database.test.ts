/**
 * Two callers of the shared voucher-line writer, through their real routes:
 *  - the Supplier Partner supplier link repair, which re-links a Goods-OTW
 *    voucher's clearing lines to the container's supplier (setLineSupplierTx);
 *  - finalizing a customer order, which renames the charge vouchers posted
 *    before finalization and their narration (updateLinesOfVoucherTx).
 *
 * Each compares every column of every voucher line of both companies before
 * and after, so a line changed by mistake, or an amount or account changed on
 * the right line, fails the test.
 */
import { describe, expect, it } from "vitest";

import { closeBooks, loadingWithBales } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type EntryRow = Row & { id: number; voucher_id: number };

/** Every voucher line of the companies, with all its columns as stored. */
async function allLines(w: FactoryWorld, companyIds: number[]): Promise<EntryRow[]> {
  const rows = await w.q<{ line: EntryRow }>(
    `SELECT to_jsonb(ve) AS line FROM voucher_entries ve WHERE ve.company_id = ANY($1::int[]) ORDER BY ve.id`,
    [companyIds]
  );
  return rows.map((row) => row.line);
}

/** The deferred voucher balance guards run only at COMMIT, which these worlds never reach. */
const runDeferredGuards = (w: FactoryWorld) => w.q("SET CONSTRAINTS ALL IMMEDIATE");

const addCompany = (w: FactoryWorld, companyType: string) =>
  w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, $2, 'USD') RETURNING id`,
    [`${w.tag}O`, companyType]
  );

describe("Supplier Partner supplier link repair", () => {
  /** A company's two suppliers and its Goods-OTW accounts. */
  async function otwBooks(w: FactoryWorld, companyId: number) {
    const supplier = (code: string) =>
      rowInserter(w.one)("suppliers", {
        company_id: companyId,
        code: `${w.tag}${companyId}${code}`,
        legal_name: code,
        email: "otw@example.test",
      });
    const account = (code: string, type: string, subType: string | null) =>
      ledgerOf(w, code, type, { company_id: companyId, sub_type: subType });
    return {
      companyId,
      before: await supplier("OLD"),
      now: await supplier("NEW"),
      goods: await account("OTW", "Asset", "sp_otw"),
      clearing: await account("OTW-CLR", "Liability", "sp_otw_clearing"),
      other: await account("OTHER", "Liability", null),
    };
  }
  type Books = Awaited<ReturnType<typeof otwBooks>>;

  /** A Goods-OTW voucher: one goods line, two clearing lines and one other line naming the voucher's supplier. */
  function otwVoucher(w: FactoryWorld, books: Books, supplierId: number, date = "2026-06-15") {
    const company = { company_id: books.companyId };
    const tagged = { ...company, supplier_id: supplierId };
    return voucherOf(
      w,
      [
        [books.goods, "100.25", "0", company],
        [books.clearing, "0", "60.15", tagged],
        [books.clearing, "0", "30.05", tagged],
        [books.other, "0", "10.05", tagged],
      ],
      { ...company, supplier_id: supplierId, voucher_date: date, source_module: "SP" }
    );
  }

  const container = (w: FactoryWorld, books: Books, supplierId: number, voucherId: number) =>
    rowInserter(w.one)("sp_containers", {
      company_id: books.companyId,
      supplier_id: supplierId,
      supplier_name: "Supplier",
      invoice_number: `${w.tag}-${voucherId}`,
      invoice_date: "2026-06-15",
      goods_otw_voucher_id: voucherId,
    });

  it("re-links only the clearing lines of the mismatched voucher and changes no amount or account", () =>
    withFactoryWorld(
      async (w) => {
        const own = await otwBooks(w, w.companyId);
        const foreign = await otwBooks(w, await addCompany(w, "supplier_partner"));
        const mismatched = await otwVoucher(w, own, own.before);
        await container(w, own, own.now, mismatched);
        const matching = await otwVoucher(w, own, own.before);
        await container(w, own, own.before, matching);
        const withoutContainer = await otwVoucher(w, own, own.before);
        const closed = await otwVoucher(w, own, own.before, "2026-03-10");
        await container(w, own, own.now, closed);
        const foreignMismatch = await otwVoucher(w, foreign, foreign.before);
        await container(w, foreign, foreign.now, foreignMismatch);
        await closeBooks(w, "2026-03-31");

        const companies = [own.companyId, foreign.companyId];
        const before = await allLines(w, companies);
        expect(before).toHaveLength(20);

        const owner = await w.agentFor("Owner");
        const plan = await owner.get("/api/sp/admin/supplier-voucher-links/plan");
        expect(plan.status).toBe(200);
        const applied = await owner
          .post("/api/sp/admin/supplier-voucher-links/apply")
          .send({ confirm: true, planHash: plan.body.planHash });
        expect(applied.status, JSON.stringify(applied.body)).toBe(200);
        expect(applied.body.appliedVoucherIds).toEqual([mismatched]);
        expect(applied.body.closedPeriodVoucherIds).toEqual([closed]);
        await runDeferredGuards(w);

        const relinked = before.filter(
          (line) => line.voucher_id === mismatched && line.ledger_account_id === own.clearing
        );
        expect(relinked.map((line) => [line.debit_amount, line.credit_amount, line.supplier_id])).toEqual([
          [0, 60.15, own.before],
          [0, 30.05, own.before],
        ]);
        expect(await allLines(w, companies)).toEqual(
          before.map((line) => (relinked.includes(line) ? { ...line, supplier_id: own.now } : line))
        );

        const headers = await w.q<{ id: number; supplier_id: number }>(
          `SELECT id, supplier_id FROM vouchers WHERE id = ANY($1::int[]) ORDER BY id`,
          [[mismatched, matching, withoutContainer, closed, foreignMismatch]]
        );
        expect(headers.map((row) => [row.id, row.supplier_id])).toEqual([
          [mismatched, own.now],
          [matching, own.before],
          [withoutContainer, own.before],
          [closed, own.before],
          [foreignMismatch, foreign.before],
        ]);
      },
      { companyType: "supplier_partner" }
    ));
});

describe("finalizing a customer order with charge vouchers posted before finalization", () => {
  /** A verified order whose charges already have their CHARGE-PRE voucher. */
  async function orderWithPostedCharges(
    w: FactoryWorld,
    accounts: { customers: number; freight: number },
    charges: [name: string, amount: string][],
    containerNumber: string | null = null
  ) {
    const { orderId, customerId } = await loadingWithBales(w, ["10.00"], "VERIFIED");
    // Finalizing opens a ledger account named after the customer, and account names are unique in a company.
    await w.q(`UPDATE customers SET legal_name = $2 WHERE id = $1`, [customerId, `Customer ${customerId}`]);
    await w.q(`UPDATE customer_orders SET container_number = $2 WHERE id = $1`, [orderId, containerNumber]);
    const posted: { chargeId: number; voucherId: number; name: string }[] = [];
    for (const [name, amount] of charges) {
      const chargeId = await rowInserter(w.one)("customer_order_charges", {
        order_id: orderId,
        name,
        amount,
        charge_type: "FREIGHT",
        ledger_account_id: accounts.freight,
      });
      const narration = `${name} before finalization`;
      const voucherId = await voucherOf(
        w,
        [
          [accounts.customers, amount, "0", { customer_id: customerId, narration }],
          [accounts.freight, "0", amount, { narration }],
        ],
        { voucher_number: `CHARGE-PRE-${orderId}-${chargeId}`, voucher_date: "2026-06-01", description: narration }
      );
      await w.q(`UPDATE customer_order_charges SET voucher_id = $2 WHERE id = $1`, [chargeId, voucherId]);
      posted.push({ chargeId, voucherId, name });
    }
    return { orderId, posted };
  }

  /** The journal finalizing adds for the order's one 10.00 bale; its lines come after every earlier line. */
  const goodsJournal = (invoice: string) => [
    [10, 0, `Factory invoice - ${invoice}`],
    [0, 10, `Factory bale sales - ${invoice}`],
  ];
  const invoiceLines = (lines: EntryRow[]) =>
    lines.map((line) => [line.debit_amount, line.credit_amount, line.narration]);

  const vouchersNamed = (w: FactoryWorld, ids: number[]) =>
    w.q(
      `SELECT id, voucher_number, description, total_amount::text AS total FROM vouchers WHERE id = ANY($1) ORDER BY id`,
      [ids]
    );

  it("renames each charge voucher's lines and leaves amounts, accounts and every other voucher alone", () =>
    withFactoryWorld(async (w) => {
      const accounts = {
        customers: await ledgerOf(w, "CUSTOMERS", "Asset"),
        freight: await ledgerOf(w, "FREIGHT", "Income"),
      };
      const order = await orderWithPostedCharges(w, accounts, [
        ["Freight", "125.55"],
        ["Handling", "40.10"],
      ]);
      const later = await orderWithPostedCharges(w, accounts, [["Trucking", "75.25"]], "TEST1234567");
      const foreignId = await addCompany(w, "factory");
      const foreign = { company_id: foreignId, narration: "Freight before finalization" };
      const foreignAsset = await ledgerOf(w, "CUSTOMERS", "Asset", { company_id: foreignId });
      const foreignIncome = await ledgerOf(w, "FREIGHT", "Income", { company_id: foreignId });
      await voucherOf(
        w,
        [
          [foreignAsset, "125.55", "0", foreign],
          [foreignIncome, "0", "125.55", foreign],
        ],
        { company_id: foreignId }
      );

      const companies = [w.companyId, foreignId];
      const before = await allLines(w, companies);
      expect(before).toHaveLength(8);
      const finalize = async (orderId: number) => {
        const reply = await w.agent.post(`/api/factory/customer-orders/${orderId}/finalize`).send({});
        expect(reply.status, JSON.stringify(reply.body)).toBe(200);
        await runDeferredGuards(w);
        return String(reply.body.invoiceNumber);
      };
      const renamed = (lines: EntryRow[], narrations: Map<number, string>) =>
        lines.map((line) => ({ ...line, narration: narrations.get(line.voucher_id) ?? line.narration }));

      const invoice = await finalize(order.orderId);
      const [freight, handling] = order.posted;
      const afterFirst = renamed(
        before,
        new Map([
          [freight.voucherId, `Freight - ${invoice}`],
          [handling.voucherId, `Handling - ${invoice}`],
        ])
      );
      const firstRun = await allLines(w, companies);
      expect(firstRun.slice(0, before.length)).toEqual(afterFirst);
      expect(invoiceLines(firstRun.slice(before.length))).toEqual(goodsJournal(invoice));
      expect(await vouchersNamed(w, [freight.voucherId, handling.voucherId])).toEqual([
        {
          id: freight.voucherId,
          voucher_number: `CHARGE-${invoice}-${freight.chargeId}-1`,
          description: `Freight - ${invoice}`,
          total: "125.55",
        },
        {
          id: handling.voucherId,
          voucher_number: `CHARGE-${invoice}-${handling.chargeId}-1`,
          description: `Handling - ${invoice}`,
          total: "40.10",
        },
      ]);

      // An order with a container names the container instead of the invoice.
      const laterInvoice = await finalize(later.orderId);
      const [trucking] = later.posted;
      const secondRun = await allLines(w, companies);
      expect(secondRun.slice(0, firstRun.length)).toEqual(
        renamed(firstRun, new Map([[trucking.voucherId, "Trucking for offloaded container - TEST1234567"]]))
      );
      expect(invoiceLines(secondRun.slice(firstRun.length))).toEqual(goodsJournal(laterInvoice));
    }));
});
