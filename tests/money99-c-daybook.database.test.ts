/**
 * Factory and global daybook rules: who may edit an old entry, how a bonus
 * voucher is voided, what the global preview shows, and how an edited receipt
 * posts. Everything is rolled back.
 */
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { db } from "../server/db";
import { sendGlobalDaybookVoucherPreview } from "../server/routes/global-transaction/globalDaybookVoucherPreview";
import {
  applyPaymentReceiptEditTx,
  paymentReceiptEditPlan,
  type PaymentReceiptEditBody,
} from "../server/services/accounting/payment-receipt/paymentReceiptVoucherEdit";
import { postPaymentReceiptVoucherTx } from "../server/services/accounting/payment-receipt-voucher-posting/paymentReceiptVoucherPosting";
import { defined } from "../shared/defined";
import { rowInserter } from "./helpers/insertRow";
import { createBonusWorld } from "./helpers/productionBonusFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { revisionWorld } from "./helpers/stockTransferRevisionWorld";

const entryRow = (w: FactoryWorld, date: string, voucherId: number | null = null) =>
  rowInserter(w.one)("factory_daybook_entries", {
    company_id: w.companyId,
    tx_date: date,
    tx_type: "PAYMENT",
    reference_id: voucherId,
    reference_table: voucherId ? "vouchers" : "manual",
    description: "First text",
    currency_code: "USD",
    amount_currency: "10.00",
    fx_rate_to_usd: "1",
    amount_usd: "10.00",
  });

describe("factory daybook entry edits", () => {
  it("reports a date the database cannot store and leaves the entry unchanged", () =>
    withFactoryWorld(async (w) => {
      const id = await entryRow(w, "2026-01-05");
      const res = await w.agent.put(`/api/factory/daybook/${id}`).send({ reason: "wrong day", txDate: "2026-02-31" });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(await w.q(`SELECT tx_date::text AS day FROM factory_daybook_entries WHERE id = $1`, [id])).toEqual([
        { day: "2026-01-05" },
      ]);
      expect(await w.q(`SELECT id FROM factory_daybook_entry_edits WHERE daybook_entry_id = $1`, [id])).toEqual([]);
    }));
});

describe("voiding a production bonus voucher from the daybook", () => {
  async function paidBonus(w: FactoryWorld) {
    const b = await createBonusWorld(w.client, w.companyId);
    const worker = await b.worker("Daily Payee");
    await b.rate("company", "1");
    await b.day("2026-01-06", worker, 5, 7);
    await b.review("2026-01-06", worker, { amount: "2.00" });
    const paid = await w.agent.post("/api/factory/staff-tracking/production-bonuses/pay").send({
      confirm: true,
      currency: "USD",
      paymentDate: "2026-01-08",
      cashAccountId: b.cashId,
      selections: [{ date: "2026-01-06", workerId: worker, expectedAmount: "2.00" }],
    });
    expect(paid.status, paid.text).toBe(201);
    const bonus = async () =>
      defined(
        (
          await w.q<{ payment: number; reversal: number | null; status: string }>(
            `SELECT payment_voucher_id AS payment, reversal_voucher_id AS reversal, status
               FROM factory_target_bonus_payments WHERE company_id = $1`,
            [w.companyId]
          )
        )[0],
        "bonus payment"
      );
    return { bonus };
  }
  const voidVoucher = (agent: FactoryWorld["agent"], voucherId: number) =>
    agent.delete(`/api/factory/daybook/entry/${-voucherId}/void`);

  it("reverses the bonus with a new voucher, keeps the payment voucher, and will not void the reversal", () =>
    withFactoryWorld(async (w) => {
      const { bonus } = await paidBonus(w);
      const before = await bonus();
      const res = await voidVoucher(w.agent, before.payment);
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ success: true, retainedAudit: true });
      const after = await bonus();
      expect(after.status).toBe("REVERSED");
      const reversal = defined(after.reversal, "reversal voucher");
      expect(
        await w.q(`SELECT id FROM vouchers WHERE id = ANY($1) AND deleted_at IS NULL`, [[before.payment, reversal]])
      ).toHaveLength(2);

      const again = await voidVoucher(w.agent, reversal);
      expect([again.status, again.body.message]).toEqual([
        409,
        "This is an accounting reversal voucher and must remain in audit history",
      ]);
      expect(await bonus()).toEqual(after);
    }));

  it("sends a manual bonus voucher back to the Production Bonus page and keeps it posted", () =>
    withFactoryWorld(async (w) => {
      const b = await createBonusWorld(w.client, w.companyId);
      const insert = rowInserter(w.one);
      const voucherId = await insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `${w.tag}MB`,
        voucher_type: "Payment",
        voucher_date: "2026-01-09",
        total_amount: "5",
      });
      await insert("factory_target_bonus_manual_payments", {
        company_id: w.companyId,
        worker_id: await b.worker("Manual Payee"),
        amount_usd: "5",
        cash_ledger_account_id: b.cashId,
        expense_ledger_account_id: b.cashId,
        payment_date: "2026-01-09",
        week_start: "2026-01-05",
        payment_voucher_id: voucherId,
        posted_by: w.userId,
        request_key: randomUUID(),
      });
      const res = await voidVoucher(w.agent, voucherId);
      expect([res.status, res.body.code]).toEqual([409, "PRODUCTION_BONUS_VOUCHER_LOCKED"]);
      expect(await w.q(`SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL`, [voucherId])).toHaveLength(1);
    }));
});

describe("global daybook preview", () => {
  const previewAs = async (w: FactoryWorld, voucherId: number, ownerId: number, userId = w.userId) => {
    const session = { userId: w.userId, currentCompanyId: w.companyId };
    const path = "/api/global/transactions";
    return sendGlobalDaybookVoucherPreview(
      { session, originalUrl: path, path } as Request,
      {} as Response,
      voucherId,
      ownerId,
      userId
    );
  };

  it("refuses a user the session does not belong to and a role without full accounts", () =>
    withFactoryWorld(async (w) => {
      const { voucherId } = await revisionWorld(w);
      const denied = { status: 403, code: "COMPANY_ACCESS_DENIED" };
      await expect(previewAs(w, voucherId, w.companyId, "somebody-else")).rejects.toMatchObject(denied);
      await w.setRole("View Only");
      await expect(previewAs(w, voucherId, w.companyId)).rejects.toMatchObject(denied);
    }));

  it("shows a stock transfer without its revisions when those cannot be read, and says so", () =>
    withFactoryWorld(async (w) => {
      const { voucherId } = await revisionWorld(w);
      const url = `/api/global/transactions/${voucherId}/detail?daybook=1`;
      const whole = await w.agent.get(url);
      expect(whole.status, whole.text).toBe(200);
      expect(whole.body).toMatchObject({ revisions: [], revisionsError: false });

      const query = w.client.query.bind(w.client);
      const outage = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
        if (/stock_transfer_revision/i.test(String(text))) return Promise.reject(new Error("no revisions"));
        return Reflect.apply(query, w.client, args);
      });
      const partial = await w.agent.get(url);
      outage.mockRestore();
      expect(partial.status).toBe(200);
      expect(partial.body).toMatchObject({ voucher: { id: voucherId }, revisions: [], revisionsError: true });
    }));
});

describe("editing a receipt voucher", () => {
  async function receiptWorld(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const ledger = (code: string, type: string) =>
      insert("ledger_accounts", {
        company_id: w.companyId,
        code: `${w.tag}${code}`,
        name: `${w.tag}${code}`,
        account_type: type,
        active: true,
      });
    const cash = await ledger("CASH", "Cash");
    const income = await ledger("INC", "Income");
    const supplier = await insert("suppliers", {
      company_id: w.companyId,
      code: `${w.tag}SU`,
      legal_name: "Mill",
      email: "",
    });
    const body = (patch: Partial<PaymentReceiptEditBody>): PaymentReceiptEditBody => ({
      voucherType: "Receipt",
      voucherDate: "2026-05-02",
      paymentAccountType: "ledger",
      paymentAccountId: cash,
      entries: [{ accountType: "ledger", accountId: income, amount: "10" }],
      notes: "Refund",
      optional: false,
      currency: "USD",
      exchangeRate: null,
      effectiveDate: null,
      ...patch,
    });
    const actor = { userId: w.userId, username: w.username };
    const post = async (data: PaymentReceiptEditBody, sourceId: string) =>
      (
        await db.transaction((tx) =>
          postPaymentReceiptVoucherTx(tx, {
            ...data,
            currency: "USD",
            exchangeRate: null,
            companyId: w.companyId,
            sourceId,
            actor,
            reason: "test",
          })
        )
      ).voucher.id;
    const edit = (voucherId: number, data: PaymentReceiptEditBody, companyId = w.companyId) =>
      db.transaction((tx) =>
        applyPaymentReceiptEditTx(tx, {
          companyId,
          voucherId,
          body: data,
          plan: defined(paymentReceiptEditPlan({ currency: "USD", exchangeRate: null }, data), "plan"),
          actor,
        })
      );
    const lines = (voucherId: number) =>
      w.q(
        `SELECT ledger_account_id AS ledger, supplier_id AS supplier, debit_amount AS debit, credit_amount AS credit
           FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC`,
        [voucherId]
      );
    return { cash, income, supplier, body, post, edit, lines };
  }

  it("keeps the money side of the receipt and posts the new amount on both lines", () =>
    withFactoryWorld(async (w) => {
      const r = await receiptWorld(w);
      const plain = await r.post(r.body({}), "receipt-1");
      const entries = [{ accountType: "ledger", accountId: r.income, amount: "12.50" }];
      await r.edit(plain, r.body({ entries }));
      expect(await r.lines(plain)).toEqual([
        { ledger: r.cash, supplier: null, debit: "12.50", credit: "0.00" },
        { ledger: r.income, supplier: null, debit: "0.00", credit: "12.50" },
      ]);
      // A supplier on the payment side is owed the money, so it is credited.
      const owed = { paymentAccountType: "supplier", paymentAccountId: r.supplier };
      const fromSupplier = await r.post(r.body(owed), "receipt-2");
      const sides = (rows: Record<string, unknown>[]) => rows.map((row) => [row.ledger, row.supplier]);
      const posted = sides(await r.lines(fromSupplier));
      await r.edit(fromSupplier, r.body({ ...owed, entries }));
      const edited = await r.lines(fromSupplier);
      expect(sides(edited)).toEqual(posted);
      expect(edited[1]).toMatchObject({ supplier: r.supplier, credit: "12.50" });
      expect(await w.q(`SELECT total_amount AS total FROM vouchers WHERE id = $1`, [fromSupplier])).toEqual([
        { total: "12.50" },
      ]);
    }));

  it("refuses a missing voucher, another company's voucher and a locked voucher", () =>
    withFactoryWorld(async (w) => {
      const r = await receiptWorld(w);
      const id = await r.post(r.body({}), "receipt-3");
      const before = await r.lines(id);
      await expect(r.edit(2_147_483_000, r.body({}))).rejects.toThrow("Voucher not found");
      await expect(r.edit(id, r.body({}), w.companyId + 1)).rejects.toThrow("belongs to a different company");
      const locked = await rowInserter(w.one)("vouchers", {
        company_id: w.companyId,
        voucher_number: `${w.tag}LOCK`,
        voucher_type: "Receipt",
        voucher_date: "2026-05-02",
        total_amount: "10",
        source_module: "ERP_MANAGEMENT_REVERSAL",
      });
      await expect(r.edit(locked, r.body({}))).rejects.toThrow("immutable");
      expect(await r.lines(id)).toEqual(before);
    }));
});
