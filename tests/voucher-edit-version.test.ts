/**
 * Optimistic concurrency on voucher edits (real database, real routes).
 *
 * GET /api/vouchers/:id returns an `editVersion`; the payment, receipt and
 * journal edit routes refuse an edit made against an older version with 409
 * STALE_DOCUMENT instead of silently overwriting the other person's save.
 * An edit that sends no version keeps working (older clients).
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "p2jeditver";
const DATE = "2026-09-10";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;

function paymentBody(amount: string, extra: Record<string, unknown> = {}) {
  return {
    voucherType: "Payment",
    voucherDate: DATE,
    paymentAccountType: "ledger",
    paymentAccountId: ctx.cashAccountId,
    paymentAccountName: "Cash",
    entries: [{ accountType: "ledger", accountId: ctx.salesAccountId, accountName: "Sales", amount }],
    notes: `Payment ${amount}`,
    currency: "USD",
    ...extra,
  };
}

function journalBody(amount: string, extra: Record<string, unknown> = {}) {
  return {
    voucherDate: DATE,
    notes: `Journal ${amount}`,
    currency: "USD",
    entries: [
      { type: "DR", accountType: "ledger", accountId: ctx.cashAccountId, amount, narration: "dr" },
      { type: "CR", accountType: "ledger", accountId: ctx.salesAccountId, amount, narration: "cr" },
    ],
    ...extra,
  };
}

async function createVoucher(path: string, body: object): Promise<number> {
  const created = await agent.post(path).send(body);
  expect(created.status, created.text).toBe(200);
  const id = created.body.voucher?.id ?? created.body.id ?? created.body.voucherId;
  expect(id).toBeTruthy();
  return Number(id);
}

async function loadedVersion(voucherId: number): Promise<string> {
  const response = await agent.get(`/api/vouchers/${voucherId}`);
  expect(response.status, response.text).toBe(200);
  expect(typeof response.body.editVersion).toBe("string");
  return response.body.editVersion as string;
}

async function totalOf(voucherId: number): Promise<number> {
  const result = await pool.query<{ total_amount: string }>(`SELECT total_amount FROM vouchers WHERE id = $1`, [
    voucherId,
  ]);
  return Number(result.rows[0].total_amount);
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  agent = request.agent(ctx.app);
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${TEST_PREFIX}_testuser`, password: "testpassword123" });
  expect(login.status).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
}, 120000);

afterAll(async () => {
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("voucher edit version checks", () => {
  it("refuses a payment edit made against a version someone else already changed", async () => {
    const voucherId = await createVoucher("/api/vouchers/payment-receipt", paymentBody("100"));
    const versionA = await loadedVersion(voucherId);
    const versionB = await loadedVersion(voucherId);
    expect(versionB).toBe(versionA);

    const first = await agent
      .patch(`/api/vouchers/${voucherId}/payment-receipt`)
      .send(paymentBody("150", { expectedVersion: versionA }));
    expect(first.status, first.text).toBe(200);

    const second = await agent
      .patch(`/api/vouchers/${voucherId}/payment-receipt`)
      .send(paymentBody("100", { notes: "typo fix", expectedVersion: versionB }));
    expect(second.status, second.text).toBe(409);
    expect(second.body.code).toBe("STALE_DOCUMENT");
    expect(second.body.message).toMatch(/someone else saved this document/i);
    expect(await totalOf(voucherId)).toBeCloseTo(150, 6);
    expect(await loadedVersion(voucherId)).not.toBe(versionA);
  });

  it("lets exactly one of two concurrent payment edits through", async () => {
    const voucherId = await createVoucher("/api/vouchers/payment-receipt", paymentBody("200"));
    const version = await loadedVersion(voucherId);

    const [a, b] = await Promise.all([
      agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send(paymentBody("210", { expectedVersion: version })),
      agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send(paymentBody("220", { expectedVersion: version })),
    ]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const winner = a.status === 200 ? 210 : 220;
    expect(await totalOf(voucherId)).toBeCloseTo(winner, 6);
  });

  it("refuses a stale journal edit", async () => {
    const voucherId = await createVoucher("/api/vouchers/journal", journalBody("300"));
    const version = await loadedVersion(voucherId);

    const first = await agent
      .patch(`/api/vouchers/${voucherId}/journal`)
      .send(journalBody("330", { expectedVersion: version }));
    expect(first.status, first.text).toBe(200);
    const second = await agent
      .patch(`/api/vouchers/${voucherId}/journal`)
      .send(journalBody("300", { expectedVersion: version }));
    expect(second.status, second.text).toBe(409);
    expect(second.body.code).toBe("STALE_DOCUMENT");
    expect(await totalOf(voucherId)).toBeCloseTo(330, 6);
  });

  it("refuses a stale edit of an optional payment on the compatibility route", async () => {
    const voucherId = await createVoucher("/api/vouchers/payment-receipt", paymentBody("400", { optional: true }));
    const version = await loadedVersion(voucherId);

    const first = await agent
      .patch(`/api/vouchers/${voucherId}/payment-receipt`)
      .send(paymentBody("410", { optional: true, expectedVersion: version }));
    expect(first.status, first.text).toBe(200);
    const second = await agent
      .patch(`/api/vouchers/${voucherId}/payment-receipt`)
      .send(paymentBody("400", { optional: true, expectedVersion: version }));
    expect(second.status, second.text).toBe(409);
    expect(second.body.code).toBe("STALE_DOCUMENT");
  });

  it("still accepts edits that send no version", async () => {
    const payment = await createVoucher("/api/vouchers/payment-receipt", paymentBody("500"));
    const journal = await createVoucher("/api/vouchers/journal", journalBody("600"));
    await loadedVersion(payment);

    const paymentEdit = await agent.patch(`/api/vouchers/${payment}/payment-receipt`).send(paymentBody("510"));
    expect(paymentEdit.status, paymentEdit.text).toBe(200);
    const journalEdit = await agent.patch(`/api/vouchers/${journal}/journal`).send(journalBody("610"));
    expect(journalEdit.status, journalEdit.text).toBe(200);
    expect(await totalOf(payment)).toBeCloseTo(510, 6);
    expect(await totalOf(journal)).toBeCloseTo(610, 6);
  });
});
