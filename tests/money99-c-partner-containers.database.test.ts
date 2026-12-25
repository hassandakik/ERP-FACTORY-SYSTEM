/** Containers and prepaid charges of a supplier-partner company: accounts, closed months, cancelling, and a database that stops answering. */
import { describe, expect, it } from "vitest";
import { stopDatabase } from "./helpers/databaseOutage";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const COUNTS = {
  vouchers: "SELECT count(*) AS count FROM vouchers WHERE company_id = $1",
  sp_prepaid_charges: "SELECT count(*) AS count FROM sp_prepaid_charges WHERE company_id = $1",
  sp_containers: "SELECT count(*) AS count FROM sp_containers WHERE company_id = $1",
};
async function partnerWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const account = (subType: string, type: string) =>
    insert("ledger_accounts", {
      company_id: w.companyId,
      code: `${w.tag}${subType}`,
      name: subType,
      account_type: type,
      sub_type: subType,
    });
  const otw = await account("sp_goods_otw", "Asset");
  const clearing = await account("sp_otw_clearing", "Liability");
  const prepaid = await account("sp_prepaid", "Asset");
  const deposit = await account("sp_deposit", "Asset");
  const bank = await insert("bank_accounts", {
    company_id: w.companyId,
    code: `${w.tag}BANK`,
    name: "Bank",
    bank_name: "Bank",
    account_number: "1",
    opening_balance: 0,
    opening_balance_side: "Dr",
  });
  const container = (more: Record<string, unknown> = {}) =>
    insert("sp_containers", {
      company_id: w.companyId,
      invoice_number: `${w.tag}INV`,
      invoice_date: "2026-01-10",
      invoice_total_usd: 500,
      supplier_name: "Supplier",
      status: "open",
      ...more,
    });
  const count = async (table: keyof typeof COUNTS) =>
    Number((await w.q<{ count: string }>(COUNTS[table], [w.companyId]))[0].count);
  return { insert, otw, clearing, prepaid, deposit, bank, container, count };
}
const partner = <T>(work: (w: FactoryWorld, p: Awaited<ReturnType<typeof partnerWorld>>) => Promise<T>) =>
  withFactoryWorld(async (w) => work(w, await partnerWorld(w)), { companyType: "supplier_partner" });

describe("prepaid charges", () => {
  const prepay = (w: FactoryWorld, body: Record<string, unknown>) =>
    w.agent.post("/api/sp/prepaid").send({
      prepaidDate: "2026-02-03",
      chargeType: "Clearing",
      agentName: "Agent",
      amountPaidUsd: "75.50",
      ...body,
    });

  it("are booked to the chosen account of the company and paid from its bank", () =>
    partner(async (w, p) => {
      const res = await prepay(w, { bankAccountId: String(p.bank), debitAccountId: String(p.deposit) });
      expect(res.status, res.text).toBe(200);
      expect(
        await w.q(
          `SELECT ledger_account_id AS account, bank_account_id AS bank, debit_amount::float8 AS debit, credit_amount::float8 AS credit
             FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC`,
          [res.body.voucherId]
        )
      ).toEqual([
        { account: p.deposit, bank: null, debit: 75.5, credit: 0 },
        { account: null, bank: p.bank, debit: 0, credit: 75.5 },
      ]);
    }));

  it("are not kept without a valid account, without a bank to pay from, or in a closed month", () =>
    partner(async (w, p) => {
      await closeBooks(w, "2026-01-31");
      const vouchers = await p.count("vouchers");
      const unknown = await prepay(w, { bankAccountId: String(p.bank), debitAccountId: "2147483000" });
      expect([unknown.status, unknown.body.message]).toEqual([400, "Debit account not found for this company"]);
      const unpaid = await prepay(w, {});
      expect(unpaid.status, unpaid.text).toBe(400);
      expect(unpaid.body.code).toEqual(expect.any(String));
      const closed = await prepay(w, { bankAccountId: String(p.bank), prepaidDate: "2026-01-20" });
      expect(closed.status, closed.text).toBe(409);
      expect(await p.count("sp_prepaid_charges")).toBe(0);
      expect(await p.count("vouchers")).toBe(vouchers);
    }));
});

describe("containers", () => {
  it("are not entered into a closed month", () =>
    partner(async (w, p) => {
      await closeBooks(w, "2026-01-31");
      const create = (invoiceDate: string) =>
        w.agent
          .post("/api/sp/containers")
          .send({ supplierName: "Supplier", invoiceNumber: "INV-9", invoiceDate, invoiceTotalUsd: "500" });
      const closed = await create("2026-01-20");
      expect(closed.status, closed.text).toBe(409);
      expect(await p.count("sp_containers")).toBe(0);
      const open = await create("2026-02-20");
      expect(open.status, open.text).toBe(200);
      expect(await p.count("sp_containers")).toBe(1);
    }));

  type Prepare = (w: FactoryWorld, p: Awaited<ReturnType<typeof partnerWorld>>) => Promise<number>;
  const voucher = (w: FactoryWorld, p: Awaited<ReturnType<typeof partnerWorld>>, more: Record<string, unknown> = {}) =>
    p.insert("vouchers", {
      company_id: w.companyId,
      voucher_number: `${w.tag}OTW`,
      voucher_type: "Journal",
      voucher_date: "2026-01-10",
      total_amount: 500,
      ...more,
    });
  it.each<[string, Prepare, number, string, string | undefined]>([
    ["it is not known", async () => 2_147_483_000, 404, "container not found", undefined],
    ["the date is not a date", (_w, p) => p.container(), 400, "YYYY-MM-DD", "10/02/2026"],
    ["it was invoiced but never booked", (_w, p) => p.container(), 409, "no Goods OTW voucher", undefined],
    [
      "its voucher was removed",
      async (w, p) => p.container({ goods_otw_voucher_id: await voucher(w, p, { deleted_at: "2026-01-11" }) }),
      409,
      "voucher is unavailable",
      undefined,
    ],
    [
      "its voucher has no lines",
      async (w, p) => p.container({ goods_otw_voucher_id: await voucher(w, p) }),
      409,
      "has no entries",
      undefined,
    ],
  ])("are not cancelled when %s", (_label, prepare, status, message, cancellationDate) =>
    partner(async (w, p) => {
      const id = await prepare(w, p);
      const vouchers = await p.count("vouchers");
      const res = await w.agent.post(`/api/sp/containers/${id}/cancel`).send({
        confirmation: "CANCEL SP CONTAINER",
        reason: "Supplier withdrew the shipment",
        idempotencyKey: `cancel-${w.tag}`,
        ...(cancellationDate ? { cancellationDate } : {}),
      });
      expect(res.status, res.text).toBe(status);
      expect(res.body.message).toContain(message);
      expect(await w.q(`SELECT id FROM sp_containers WHERE id = $1 AND status <> 'open'`, [id])).toEqual([]);
      expect(await p.count("vouchers")).toBe(vouchers);
    })
  );
});

describe("when the database stops answering", () => {
  it.each(["/api/sp/prepaid", "/api/sp/containers/ID", "/api/sp/containers/ID/line-preview"])(
    "%s reports a server error instead of an empty answer",
    (path) =>
      partner(async (w, p) => {
        const url = path.replace("ID", String(await p.container()));
        expect((await w.agent.get(url)).status).toBe(200);
        const outage = stopDatabase(w);
        const res = await w.agent.get(url);
        outage.restore();
        expect(outage.refused()).toBeGreaterThan(0);
        expect(res.status).toBe(500);
        expect(res.body.message).toEqual(expect.any(String));
      })
  );

  it("a new container is reported as not saved", () =>
    partner(async (w, p) => {
      const outage = stopDatabase(w);
      const res = await w.agent
        .post("/api/sp/containers")
        .send({ supplierName: "Supplier", invoiceNumber: "INV-9", invoiceDate: "2026-02-20", invoiceTotalUsd: "500" });
      outage.restore();
      expect(res.status).toBe(503);
      expect(await p.count("sp_containers")).toBe(0);
    }));
});
