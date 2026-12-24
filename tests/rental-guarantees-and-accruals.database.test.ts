/** Guarantees moved to rent, cash or the statement, contract notes, accrual reversal, transfer rules and statement files. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ledger } from "./helpers/voucherReadFixture";

const MISSING = 2_147_481_900;
const PREFIX = {
  ERP: "/api/erp/rental",
  FACTORY: "/api/factory/rental",
  PROPERTIES: "/api/properties/rental",
} as const;
type Module = keyof typeof PREFIX;

const monthStart = (back: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 10);
};
const today = () => new Date().toISOString().slice(0, 10);

async function lease(w: FactoryWorld, module: Module, unitType = "WAREHOUSE", startDate = monthStart(2), unit = "A3") {
  const unitId = await w.one(
    `INSERT INTO property_units (company_id, unit_number, unit_type, location_group, module) VALUES ($1, $4, $2, 'Kolwezi', $3) RETURNING id`,
    [w.companyId, unitType, module, unit]
  );
  const contractId = await w.one(
    `INSERT INTO property_contracts (company_id, unit_id, tenant_name, start_date, rental_amount, module, guarantee_amount)
     VALUES ($1, $2, 'Mr Tenant', $3, 100, $4, 250) RETURNING id`,
    [w.companyId, unitId, startDate, module]
  );
  return { unitId, contractId, url: `${PREFIX[module]}/contracts/${contractId}` };
}
const months = (w: FactoryWorld, contractId: number) =>
  w.q(
    `SELECT expected_amount AS expected, paid_amount AS paid FROM property_monthly_ledger WHERE contract_id = $1 ORDER BY year, month`,
    [contractId]
  );
/** Every live posting of the company: account name, debit, credit. */
const postings = async (w: FactoryWorld) =>
  (
    await w.q<{ name: string; debit: string; credit: string }>(
      `SELECT a.name, e.debit_amount AS debit, e.credit_amount AS credit FROM voucher_entries e
         JOIN vouchers v ON v.id = e.voucher_id AND v.deleted_at IS NULL
         JOIN ledger_accounts a ON a.id = e.ledger_account_id
        WHERE v.company_id = $1 ORDER BY e.id`,
      [w.companyId]
    )
  ).map((row) => [row.name, row.debit, row.credit]);

describe("a guarantee used as rent", () => {
  it.each([
    ["ERP", "SHOP", "Shops", "Security Deposits Paid"],
    ["FACTORY", "WAREHOUSE", "", "Security Deposits Paid"],
    ["PROPERTIES", "WAREHOUSE", "Tenant Deposits", "Rental Income"],
  ] as const)("in %s pays the oldest months, posts once and can be undone", (module, unitType, debited, credited) =>
    withFactoryWorld(async (w) => {
      const { url, contractId } = await lease(w, module, unitType);
      const body = {
        amount: "250.00",
        paymentDate: monthStart(2),
        notes: "moving out",
        clientRequestId: `${w.tag}-rent`,
      };
      const apply = () => w.agent.post(`${url}/guarantee-to-rent`).send(body);
      expect(
        (
          await w.agent
            .post(`${PREFIX[module]}/contracts/${MISSING}/guarantee-to-rent`)
            .send({ ...body, clientRequestId: undefined })
        ).status
      ).toBe(404);
      const applied = await apply();
      expect(applied.status, applied.text).toBe(200);
      expect(applied.body.allocations).toHaveLength(3);
      expect((await months(w, contractId)).map((row) => row.paid)).toEqual(["100.00", "100.00", "50.00"]);
      const rows = await postings(w);
      expect(rows.map(([, debit, credit]) => [debit, credit])).toEqual([
        ["250.00", "0.00"],
        ["0.00", "250.00"],
      ]);
      expect(rows[0][0]).toContain(debited);
      expect(rows[1][0]).toContain(credited);
      const undo = () => w.agent.post(`${url}/undo-guarantee-as-rent`).send({});
      expect((await undo()).body).toEqual({ ok: true, reversed: 3 });
      expect((await months(w, contractId)).map((row) => row.paid)).toEqual(["0.00", "0.00", "0.00"]);
      expect(await postings(w)).toEqual([]);
      expect((await undo()).body).toMatchObject({ reversed: 0, message: "No guarantee-applied payments found" });
      expect(
        (await w.agent.post(`${PREFIX[module]}/contracts/${MISSING}/undo-guarantee-as-rent`).send({})).status
      ).toBe(404);
    })
  );
});

describe("a guarantee paid out or received", () => {
  it.each([
    ["ERP", "Security Deposits Paid"],
    ["PROPERTIES", "Tenant Deposits"],
  ] as const)("in %s goes to cash with one voucher and a payment-log line", (module, deposit) =>
    withFactoryWorld(async (w) => {
      const { url, contractId } = await lease(w, module);
      const cash = await ledger(w);
      const send = (target: string, body: object = {}) =>
        w.agent.post(`${target}/guarantee-to-cash`).send({ amount: "250.00", cashAccountId: cash, ...body });
      expect((await send(`${PREFIX[module]}/contracts/${MISSING}`)).status).toBe(404);
      const moved = await send(url, { notes: "back", clientRequestId: `${w.tag}-cash` });
      expect(moved.status, moved.text).toBe(200);
      const rows = await postings(w);
      expect(rows[0].slice(1)).toEqual(["250.00", "0.00"]);
      expect(rows[1]).toEqual([deposit, "0.00", "250.00"]);
      await send(url, { notes: "back", clientRequestId: `${w.tag}-cash` });
      expect(await postings(w)).toHaveLength(2);
      const paid = await w.q(`SELECT amount, notes FROM property_payments WHERE contract_id = $1`, [contractId]);
      expect(paid).toEqual([
        { amount: "250.00", notes: `[Guarantee ${module === "ERP" ? "release" : "Received"}] back` },
      ]);
    })
  );

  it("is put on the statement, posted against cash once, and can be taken off again", () =>
    withFactoryWorld(async (w) => {
      const { url, contractId } = await lease(w, "ERP");
      const cash = await ledger(w);
      const post = (body: object) => w.agent.post(`${url}/guarantee-to-statement`).send(body);
      const first = await post({ amount: "250.00", cashAccountId: cash, notes: "signed" });
      expect(first.status, first.text).toBe(200);
      const rows = await postings(w);
      expect(rows.find(([name]) => name === "Security Deposits Paid")?.slice(1)).toEqual(["250.00", "0.00"]);
      expect(rows).toHaveLength(2);
      const flag = async () =>
        (
          await w.q(`SELECT guarantee_posted_to_statement AS posted, notes FROM property_contracts WHERE id = $1`, [
            contractId,
          ])
        )[0];
      expect(await flag()).toEqual({ posted: true, notes: "GUARANTEE→STMT: 250.00 (signed)" });
      expect((await w.agent.delete(`${url}/guarantee-to-statement`).send({})).body).toEqual({ ok: true });
      expect((await flag()).posted).toBe(false);
      expect((await post({ amount: "250.00", cashAccountId: cash })).status).toBe(200);
      expect(await postings(w)).toHaveLength(2);
      const gone = `${PREFIX.ERP}/contracts/${MISSING}/guarantee-to-statement`;
      expect((await w.agent.post(gone).send({ amount: "1.00" })).status).toBe(404);
      expect((await w.agent.delete(gone).send({})).status).toBe(404);
    }));
});

describe("contract notes", () => {
  it("are saved, cleared and refused for an unknown contract", () =>
    withFactoryWorld(async (w) => {
      const { url, contractId } = await lease(w, "PROPERTIES");
      const read = async () =>
        (await w.q(`SELECT notes, statement_note FROM property_contracts WHERE id = $1`, [contractId]))[0];
      const save = (path: string, body: object) => w.agent.patch(path).send(body);
      expect((await save(`${url}/note`, { notes: "pays late" })).body).toEqual({ ok: true });
      expect((await save(`${url}/statement-note`, { statementNote: "bank only" })).body).toEqual({ ok: true });
      expect(await read()).toEqual({ notes: "pays late", statement_note: "bank only" });
      await save(`${url}/note`, { notes: "" });
      await save(`${url}/statement-note`, { statementNote: "" });
      expect(await read()).toEqual({ notes: null, statement_note: null });
      const gone = `${PREFIX.PROPERTIES}/contracts/${MISSING}`;
      expect((await save(`${gone}/note`, { notes: "x" })).status).toBe(404);
      expect((await save(`${gone}/statement-note`, { statementNote: "x" })).status).toBe(404);
    }));
});

describe("taking back a month's rent accrual", () => {
  it("reverses an unpaid shop month and refuses every other case", () =>
    withFactoryWorld(async (w) => {
      const { contractId, unitId } = await lease(w, "ERP", "SHOP");
      const depot = await lease(w, "ERP", "WAREHOUSE", monthStart(2), "B1");
      const voucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1, $2, 'Journal', $3, 100) RETURNING id`,
        [w.companyId, `${w.tag}-ACC`, monthStart(0)]
      );
      const row = (contract: number, unit: number, month: number, paid: string, accrual: number | null) =>
        w.one(
          `INSERT INTO property_monthly_ledger (company_id, contract_id, unit_id, module, year, month, expected_amount, paid_amount, accrual_voucher_id)
           VALUES ($1, $2, $3, 'ERP', 2026, $4, 100, $5, $6) RETURNING id`,
          [w.companyId, contract, unit, month, paid, accrual]
        );
      const drop = (id: number) => w.agent.delete(`${PREFIX.ERP}/ledger/${id}/accrual`).send({});
      expect((await drop(MISSING)).status).toBe(404);
      expect((await drop(await row(contractId, unitId, 1, "0", null))).body.message).toBe(
        "This month has no posted accrual to reverse"
      );
      expect((await drop(await row(contractId, unitId, 2, "40", voucher))).body.message).toContain(
        "Cannot reverse: 40.00"
      );
      expect((await drop(await row(depot.contractId, depot.unitId, 2, "0", voucher))).body.message).toContain(
        "SHOP units"
      );
      const month = await row(contractId, unitId, 3, "0", voucher);
      const reversed = await drop(month);
      expect(reversed.status, reversed.text).toBe(200);
      const rows = await postings(w);
      expect(rows.map(([, debit, credit]) => [debit, credit])).toEqual([
        ["100.00", "0.00"],
        ["0.00", "100.00"],
      ]);
      expect(rows[0][0]).toContain("Accrued Rent");
      expect(rows[1][0]).toContain("Shops");
      expect(await w.q(`SELECT accrual_voucher_id FROM property_monthly_ledger WHERE id = $1`, [month])).toEqual([
        { accrual_voucher_id: null },
      ]);
      expect((await drop(month)).status).toBe(400);
    }));
});

describe("automatic rent transfer rules", () => {
  it("name accounts the user really holds, and are listed with their names", () =>
    withFactoryWorld(async (w) => {
      const url = `${PREFIX.ERP}/auto-transfer-config`;
      const dest = await w.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, 'Rent Holder', 'erp') RETURNING id`,
        [`${w.tag}D`]
      );
      const target = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'RC', 'Rent cash', 'Cash') RETURNING id`,
        [dest]
      );
      const source = await ledger(w, "Shop till");
      const save = (body: object) =>
        w.agent.post(url).send({
          destCompanyId: dest,
          destLedgerAccountId: target,
          sourceCashAccountIds: [source],
          enabled: true,
          ...body,
        });
      expect((await save({})).status).toBe(403);
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        w.userId,
        dest,
      ]);
      expect((await save({ destLedgerAccountId: source })).body.message).toContain(
        "does not belong to the destination company"
      );
      expect((await save({ sourceCashAccountIds: [target] })).body.message).toContain("must belong to this company");
      const saved = await save({});
      expect(saved.status, saved.text).toBe(201);
      expect((await save({ sourceCashAccountIds: [] })).status).toBe(201);
      const listed = (await w.agent.get(url)).body;
      const text = JSON.stringify(listed);
      expect(text).toContain("Rent Holder");
      expect(text).toContain("Shop till");
    }));
});

describe("statement files", () => {
  it("export the running contract without writing its months, and a former tenant's contract on four sheets", () =>
    withFactoryWorld(async (w) => {
      const { unitId, contractId } = await lease(w, "PROPERTIES");
      const file = (id: number, query: object = {}) =>
        w.agent
          .get(`${PREFIX.PROPERTIES}/units/${id}/statement/export`)
          .query(query)
          .buffer(true)
          .parse((res, done) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
            res.on("end", () => done(null, Buffer.concat(chunks)));
          });
      expect((await file(MISSING)).status).toBe(404);
      expect((await file(unitId)).headers["content-type"]).toContain("spreadsheetml");
      expect(await months(w, contractId)).toEqual([]);
      await w.q(
        `INSERT INTO property_monthly_ledger (company_id, contract_id, unit_id, module, year, month, expected_amount, paid_amount)
         VALUES ($1, $2, $3, 'PROPERTIES', extract(year from now())::int, extract(month from now())::int, 0, 0)`,
        [w.companyId, contractId, unitId]
      );
      const detail = await w.agent.get(`${PREFIX.PROPERTIES}/units/${unitId}/detail`);
      expect(detail.status, detail.text).toBe(200);
      await w.q(`UPDATE property_contracts SET status = 'ENDED', end_date = $2 WHERE id = $1`, [contractId, today()]);
      expect((await file(unitId)).status).toBe(404);
      expect((await file(unitId, { formerContractId: "x" })).status).toBe(400);
      expect((await file(unitId, { formerContractId: MISSING })).status).toBe(404);
      const former = await file(unitId, { formerContractId: contractId });
      expect(former.headers["content-disposition"]).toContain("Former");
    }));
});
