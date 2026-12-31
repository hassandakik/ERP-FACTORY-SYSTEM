import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "rentalcalendarflow";
const AS_OF = "2026-12-02";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;

async function q(text: string, params: unknown[] = []) {
  return (await pool.query(text, params)).rows;
}

async function createCompany(code: string, currency: "USD" | "ZMW") {
  const response = await agent.post("/api/companies").send({
    code,
    name: `${PREFIX}_${code}`,
    companyType: "erp",
    active: true,
    baseCurrency: "USD",
    displayCurrency: currency,
    parentCompanyId: null,
  });
  expect(response.status).toBe(201);
  expect(response.body.rentalBillingDefault).toBe("CALENDAR_MONTH");
  const companyId = Number(response.body.id);
  await q(
    `INSERT INTO user_company_roles (user_id,company_id,role,can_sell_negative_stock,pos_view_only,
       daybook_edit_days,can_access_customers,can_delete_records)
     VALUES ($1,$2,'Admin',true,false,9999,true,true)`,
    [ctx.userId, companyId]
  );
  const [cash] = await q(
    `INSERT INTO ledger_accounts
       (company_id,code,name,account_type,opening_balance,opening_balance_side,active)
     VALUES ($1,$2,$3,'Cash','0','Dr',true) RETURNING id`,
    [companyId, `${code}-CASH`, `${code} Rental Cash`]
  );
  if (currency === "ZMW") {
    await q(
      `INSERT INTO exchange_rates (company_id,from_currency,to_currency,rate,effective_date)
       VALUES ($1,'USD','ZMW','21.500000',$2)`,
      [companyId, AS_OF]
    );
  }
  expect((await agent.post("/api/auth/set-company").send({ companyId })).status).toBe(200);
  return { companyId, cashAccountId: Number(cash.id) };
}

async function createCalendarLease(input: {
  companyId: number;
  code: string;
  currency: "USD" | "ZMW";
  monthly: string;
  opening: string;
}) {
  const unit = await agent.post("/api/erp/rental/units").send({
    unitType: "SHOP",
    unitNumber: `${input.code}-SHOP`,
    locationGroup: "Calendar leases",
    active: true,
    clientRequestId: `${input.code}-unit`,
  });
  expect(unit.status).toBe(200);
  const contract = await agent.post("/api/erp/rental/contracts").send({
    unitId: unit.body.id,
    tenantName: `${input.code} tenant`,
    rentalAmount: input.monthly,
    openingAmount: Number(input.opening).toFixed(2),
    startDate: "2026-11-15",
    currency: input.currency,
    clientRequestId: `${input.code}-contract`,
  });
  expect(contract.status).toBe(200);
  expect(contract.body).toMatchObject({
    billingPolicy: "CALENDAR_MONTH",
    openingProration: "ACTUAL_DAYS",
    openingAmount: Number(input.opening).toFixed(2),
  });
  return { unitId: Number(unit.body.id), contractId: Number(contract.body.id) };
}

async function payment(input: {
  contractId: number;
  cashAccountId: number;
  currency: "USD" | "ZMW";
  amount: string;
  requestId: string;
}) {
  return agent.post("/api/erp/rental/payments").set("X-Client-Date", AS_OF).send({
    contractId: input.contractId,
    cashAccountId: input.cashAccountId,
    amount: input.amount,
    paymentDate: AS_OF,
    currency: input.currency,
    scheduleFuturePayment: false,
    clientRequestId: input.requestId,
  });
}

beforeAll(async () => {
  // The story ends in December 2026: with the real clock, accruals would also post every later month.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${AS_OF}T12:00:00Z`));
  ctx = await seedTestData(PREFIX);
  agent = request.agent(ctx.app);
  const login = await agent.post("/api/auth/login").send({
    username: `${PREFIX}_testuser`,
    password: "testpassword123",
  });
  expect(login.status).toBe(200);
}, 120_000);

afterAll(async () => {
  await cleanupTestData(PREFIX);
  closeTestServer();
  vi.useRealTimers();
}, 120_000);

describe("new-company calendar rental flow", () => {
  it("settles USD opening and December rent through the real routes", async () => {
    const company = await createCompany(`${PREFIX}USD`, "USD");
    const lease = await createCalendarLease({
      ...company,
      code: "USD",
      currency: "USD",
      monthly: "2100",
      opening: "1050",
    });
    const posted = await payment({
      ...company,
      contractId: lease.contractId,
      currency: "USD",
      amount: "3150",
      requestId: "usd-settle",
    });
    expect(posted.status).toBe(200);

    const detail = await agent.get(`/api/erp/rental/units/${lease.unitId}/detail`).set("X-Client-Date", AS_OF);
    expect(detail.status).toBe(200);
    expect(
      detail.body.ledger.map((row: Record<string, unknown>) => ({
        period: `${row.year}-${row.month}`,
        expected: row.expectedAmount,
        paid: row.effectivePaidAmount,
        outstanding: row.outstanding,
      }))
    ).toEqual([
      { period: "2026-11", expected: "1050.00", paid: 1050, outstanding: 0 },
      { period: "2026-12", expected: "2100.00", paid: 2100, outstanding: 0 },
    ]);

    const net = await agent.get(`/api/stats/net-profit?toDate=${AS_OF}`);
    expect(net.status).toBe(200);
    expect(net.body.forUs.accounts.some((row: { name: string }) => row.name === "Prepaid Rent")).toBe(false);
    expect(net.body.onUs.accounts.some((row: { name: string }) => row.name === "Rent Payable")).toBe(false);
  });

  it("keeps USD payable visible beside a settled ZMW lease and refuses a missing rate only for a non-zero ZMW balance", async () => {
    const company = await createCompany(`${PREFIX}MIXED`, "ZMW");
    const usd = await createCalendarLease({
      ...company,
      code: "MIXED-USD",
      currency: "USD",
      monthly: "2100",
      opening: "1050",
    });
    const settledZmw = await createCalendarLease({
      ...company,
      code: "MIXED-ZMW",
      currency: "ZMW",
      monthly: "13000",
      opening: "6500",
    });
    expect(
      (
        await payment({
          ...company,
          contractId: settledZmw.contractId,
          currency: "ZMW",
          amount: "19500",
          requestId: "mixed-zmw-settle",
        })
      ).status
    ).toBe(200);
    await q(`DELETE FROM exchange_rates WHERE company_id=$1`, [company.companyId]);

    const net = await agent.get(`/api/stats/net-profit?toDate=${AS_OF}`);
    expect(net.status).toBe(200);
    expect(net.body.onUs.accounts.find((row: { name: string }) => row.name === "Rent Payable")).toMatchObject({
      value: 3150,
    });
    expect(usd.contractId).toBeGreaterThan(0);

    await createCalendarLease({
      ...company,
      code: "MIXED-ZMW-OPEN",
      currency: "ZMW",
      monthly: "4300",
      opening: "2150",
    });
    const incomplete = await agent.get("/api/stats/net-profit?toDate=2026-12-03");
    expect(incomplete.status).toBe(409);
    expect(incomplete.body).toMatchObject({
      code: "RENTAL_RATE_REQUIRED",
      currency: "ZMW",
      date: "2026-12-03",
    });
  });

  it("keeps ZMW native books, converts only the genuine advance, rolls over, and is idempotent", async () => {
    const company = await createCompany(`${PREFIX}ZMW`, "ZMW");
    const lease = await createCalendarLease({
      ...company,
      code: "ZMW",
      currency: "ZMW",
      monthly: "13000",
      opening: "6500",
    });
    const posted = await payment({
      ...company,
      contractId: lease.contractId,
      currency: "ZMW",
      amount: "21650",
      requestId: "zmw-advance",
    });
    expect(posted.status).toBe(200);

    const paymentRows = await q(
      `SELECT amount::text,for_year,for_month,exchange_rate::text,voucher_id
       FROM property_payments WHERE contract_id=$1 ORDER BY for_year,for_month`,
      [lease.contractId]
    );
    expect(paymentRows.map((row) => [row.amount, row.for_year, row.for_month])).toEqual([
      ["6500.00", 2026, 11],
      ["13000.00", 2026, 12],
      ["2150.00", 2027, 1],
    ]);
    expect(new Set(paymentRows.map((row) => Number(row.exchange_rate)))).toEqual(new Set([21.5]));
    const voucherLines = await q(
      `SELECT transaction_currency,transaction_debit_amount::text,transaction_credit_amount::text,
              base_debit_amount::text,base_credit_amount::text,historical_exchange_rate::text
       FROM voucher_entries WHERE voucher_id=$1 ORDER BY id`,
      [paymentRows[0].voucher_id]
    );
    expect(voucherLines.every((row) => row.transaction_currency === "ZMW")).toBe(true);
    expect(voucherLines.every((row) => Number(row.historical_exchange_rate) === 21.5)).toBe(true);
    expect(voucherLines.reduce((sum, row) => sum + Number(row.transaction_debit_amount), 0)).toBe(21650);
    expect(voucherLines.reduce((sum, row) => sum + Number(row.base_debit_amount), 0)).toBeCloseTo(21650 / 21.5, 2);

    const december = await agent.get(`/api/erp/rental/units/${lease.unitId}/detail`).set("X-Client-Date", AS_OF);
    expect(december.status).toBe(200);
    expect(
      december.body.ledger.find((row: { year: number; month: number }) => row.year === 2026 && row.month === 11)
    ).toMatchObject({ expectedAmount: "6500.00", effectivePaidAmount: 6500, outstanding: 0 });
    expect(
      december.body.ledger.find((row: { year: number; month: number }) => row.year === 2026 && row.month === 12)
    ).toMatchObject({ expectedAmount: "13000.00", effectivePaidAmount: 13000, outstanding: 0 });

    const net = await agent.get(`/api/stats/net-profit?toDate=${AS_OF}`);
    expect(net.status).toBe(200);
    expect(net.body.forUs.accounts.find((row: { name: string }) => row.name === "Prepaid Rent")).toMatchObject({
      value: 100,
    });

    const january = await agent.get(`/api/erp/rental/units/${lease.unitId}/detail`).set("X-Client-Date", "2027-01-01");
    expect(january.status).toBe(200);
    expect(
      january.body.ledger.find((row: { year: number; month: number }) => row.year === 2027 && row.month === 1)
    ).toMatchObject({ expectedAmount: "13000.00", effectivePaidAmount: 2150, outstanding: 10850 });

    const vouchersBefore = Number(
      (await q(`SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1`, [company.companyId]))[0].n
    );
    const firstAccrual = await agent.post("/api/erp/rental/accruals/post-due").send({ companyId: company.companyId });
    expect(firstAccrual.status).toBe(200);
    const secondAccrual = await agent.post("/api/erp/rental/accruals/post-due").send({ companyId: company.companyId });
    expect(secondAccrual.status).toBe(200);
    const vouchersAfter = Number(
      (await q(`SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1`, [company.companyId]))[0].n
    );
    expect(vouchersAfter).toBe(vouchersBefore);
    expect(secondAccrual.body.accrued).toBe(0);

    const [retained] = await q(
      `INSERT INTO ledger_accounts
       (company_id,code,name,account_type,opening_balance,opening_balance_side,active)
       VALUES ($1,$2,'Retained Earnings','Equity','0','Cr',true) RETURNING id`,
      [company.companyId, `${PREFIX}ZMW-RE`]
    );
    const close = await agent.post("/api/fiscal-period/close").send({
      periodStartDate: "2026-12-01",
      periodEndDate: AS_OF,
      retainedEarningsAccountId: retained.id,
      notes: "calendar rental closed-period proof",
    });
    expect(close.status).toBe(200);
    const refused = await payment({
      ...company,
      contractId: lease.contractId,
      currency: "ZMW",
      amount: "21.50",
      requestId: "zmw-closed",
    });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("ACCOUNTING_PERIOD_CLOSED");
  });

  it.each(["23", "21"])(
    "clears accrued ZMW rent in both native and USD books when paid at rate %s",
    async (paymentRate) => {
      const code = `${PREFIX}FX${paymentRate}`;
      const company = await createCompany(code, "ZMW");
      await q(`DELETE FROM exchange_rates WHERE company_id=$1`, [company.companyId]);
      await q(
        `INSERT INTO exchange_rates (company_id,from_currency,to_currency,rate,effective_date)
         VALUES ($1,'USD','ZMW','22','2026-11-01')`,
        [company.companyId]
      );
      const lease = await createCalendarLease({
        ...company,
        code: `FX${paymentRate}`,
        currency: "ZMW",
        monthly: "13000",
        opening: "6500",
      });

      const accrued = await agent.post("/api/erp/rental/accruals/post-due").send({ companyId: company.companyId });
      expect(accrued.status).toBe(200);
      expect(accrued.body.accrued).toBeGreaterThanOrEqual(2);
      await q(
        `INSERT INTO exchange_rates (company_id,from_currency,to_currency,rate,effective_date)
         VALUES ($1,'USD','ZMW',$2,$3)`,
        [company.companyId, paymentRate, AS_OF]
      );
      const posted = await payment({
        ...company,
        contractId: lease.contractId,
        currency: "ZMW",
        amount: "19500",
        requestId: `zmw-accrued-${paymentRate}`,
      });
      expect(posted.status).toBe(200);

      const [payable] = await q(
        `SELECT id FROM ledger_accounts
         WHERE company_id=$1 AND deleted_at IS NULL
           AND (name='Accrued Rent Payable' OR code LIKE 'ACC-RENT-PAY%' OR code LIKE 'ACCR-RENT-PAY%')
         ORDER BY id LIMIT 1`,
        [company.companyId]
      );
      expect(payable?.id).toBeTruthy();
      const [balance] = await q(
        `SELECT
           COALESCE(SUM(transaction_credit_amount-transaction_debit_amount),0)::text AS native_balance,
           COALESCE(SUM(base_credit_amount-base_debit_amount),0)::text AS usd_balance
         FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
         WHERE e.company_id=$1 AND e.ledger_account_id=$2
           AND v.deleted_at IS NULL AND v.optional=FALSE`,
        [company.companyId, payable.id]
      );
      expect(Number(balance.native_balance)).toBeCloseTo(0, 6);
      expect(Number(balance.usd_balance)).toBeCloseTo(0, 6);
      const payableLines = await q(
        `SELECT historical_exchange_rate::text,transaction_debit_amount::text,transaction_credit_amount::text
         FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
         WHERE e.company_id=$1 AND e.ledger_account_id=$2
           AND v.deleted_at IS NULL AND v.optional=FALSE`,
        [company.companyId, payable.id]
      );
      expect(new Set(payableLines.map((row) => Number(row.historical_exchange_rate)))).toEqual(new Set([22]));
      expect(payableLines.reduce((sum, row) => sum + Number(row.transaction_debit_amount), 0)).toBe(19500);
      expect(payableLines.reduce((sum, row) => sum + Number(row.transaction_credit_amount), 0)).toBe(19500);
      const [cashLine] = await q(
        `SELECT e.historical_exchange_rate::text
         FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
         WHERE e.company_id=$1 AND e.ledger_account_id=$2 AND v.voucher_type='Payment'
           AND v.deleted_at IS NULL AND v.optional=FALSE
         ORDER BY e.id DESC LIMIT 1`,
        [company.companyId, company.cashAccountId]
      );
      expect(Number(cashLine.historical_exchange_rate)).toBe(Number(paymentRate));

      const [realized] = await q(
        `SELECT COALESCE(SUM(e.base_debit_amount-e.base_credit_amount),0)::text AS amount
         FROM voucher_entries e JOIN ledger_accounts a ON a.id=e.ledger_account_id
         JOIN vouchers v ON v.id=e.voucher_id
         WHERE e.company_id=$1 AND a.code='FX-REALIZED'
           AND v.deleted_at IS NULL AND v.optional=FALSE`,
        [company.companyId]
      );
      expect(Math.abs(Number(realized.amount))).toBeGreaterThan(0.01);
    }
  );
});
