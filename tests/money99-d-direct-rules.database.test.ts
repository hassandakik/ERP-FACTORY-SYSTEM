/** Rules held by the services themselves, for callers that reach them without the route in front. */
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { orderHasRetailSackClaimTx } from "../server/services/factory/customer-orders/shared/orderChargeLedger";
import { lockOrderForChargeEditTx } from "../server/routes/factory/customer-orders/order-charges/registerOrderChargeCreateRoutes";
import { syncProformaReservations } from "../server/services/factory/stock-allocation-v2/_stockReservationHelper";
import { prepareBalesForPhysicalDeletionTx } from "../server/services/factory/stock/prepareBalesForPhysicalDeletionTx";
import { gitUpload } from "../server/routes/git/_helpersFifoAllocate";
import { reconcileSalaryAdvanceBalances } from "../server/services/employees/salaryAdvanceReconcile";
import { syncJournalToOrderChargeTx } from "../server/services/vouchers/syncJournalToOrderChargeTx";
import { updateActiveJournalTx } from "../server/services/vouchers/updateActiveJournalTx";
import { buildManualJournalPostingRequest } from "../server/services/accounting/manualJournalPosting";
import { FILE_SIZE_LIMITS } from "../shared/fileSizePolicy";
import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";

async function customerOrder(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const customer = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Buyer" });
  const order = await insert("customer_orders", { company_id: w.companyId, customer_id: customer, order_date: DAY });
  return { insert, customer, order };
}

describe("an active journal edit", () => {
  it("is refused for a voucher that is gone or still optional, and leaves its lines alone", () =>
    withFactoryWorld(async (w) => {
      const [rent, till] = [await ledgerOf(w, "RENT", "Expense"), await ledgerOf(w, "TILL", "Cash")];
      const optional = await voucherOf(
        w,
        [
          [rent, "5", "0"],
          [till, "0", "5"],
        ],
        { optional: true }
      );
      const before = await linesOf(w, optional);
      const built = buildManualJournalPostingRequest({
        companyId: w.companyId,
        voucherNumber: `${w.tag}J`,
        voucherDate: DAY,
        entries: [
          { type: "DR", accountType: "ledger", accountId: rent, amount: "9" },
          { type: "CR", accountType: "ledger", accountId: till, amount: "9" },
        ],
      });
      const edit = (voucherId: number) =>
        db.transaction((tx) =>
          updateActiveJournalTx(tx, {
            companyId: w.companyId,
            voucherId,
            built,
            counterpart: null,
            actor: { userId: w.userId, username: w.username },
          })
        );
      await expect(edit(2_147_480_001)).rejects.toThrow("Voucher not found or already deleted");
      await expect(edit(optional)).rejects.toThrow("Optional journal transitions must use the compatibility route");
      expect(await linesOf(w, optional)).toEqual(before);
    }));

  it("updates the one order charge on the same account that has no voucher yet", () =>
    withFactoryWorld(async (w) => {
      const { insert, customer, order } = await customerOrder(w);
      const income = await ledgerOf(w, "FREIGHTIN", "Income");
      const charge = await insert("customer_order_charges", {
        order_id: order,
        name: "Freight",
        amount: "10",
        ledger_account_id: income,
      });
      const voucher = await voucherOf(w, [[income, "0", "25"]]);
      const line = { customerId: null, ledgerAccountId: null, debitAmount: "0", creditAmount: "0" };
      await db.transaction((tx) =>
        syncJournalToOrderChargeTx(
          tx,
          w.companyId,
          [
            { ...line, customerId: customer, debitAmount: "25" },
            { ...line, ledgerAccountId: income, creditAmount: "25" },
          ],
          voucher,
          { userId: w.userId, username: w.username }
        )
      );
      const [stored] = await w.q("SELECT amount FROM customer_order_charges WHERE id = $1", [charge]);
      expect(Number(stored.amount)).toBe(25);
    }));
});

describe("order charges and reservations", () => {
  it("lock the charges of an order whose sacks a shop already claimed", () =>
    withFactoryWorld(async (w) => {
      const { insert, order } = await customerOrder(w);
      const lock = () => db.transaction((tx) => lockOrderForChargeEditTx(tx, w.companyId, order));
      expect((await lock()).id).toBe(order);
      await insert("retail_stock_operations", {
        company_id: w.companyId,
        operation_type: "sack_factory_claim",
        idempotency_key: `${w.tag}-claim`,
        created_by: w.userId,
        metadata: JSON.stringify({ orderId: String(order) }),
      });
      expect(await db.transaction((tx) => orderHasRetailSackClaimTx(tx, w.companyId, order))).toBe(true);
      await expect(lock()).rejects.toMatchObject({ status: 409 });
    }));

  it("release what an active proforma without lines had reserved", () =>
    withFactoryWorld(async (w) => {
      const { insert, customer } = await customerOrder(w);
      const company_id = w.companyId;
      const proforma = await insert("customer_proformas", {
        company_id,
        customer_id: customer,
        name: "Empty",
        is_active: true,
      });
      await insert("proforma_stock_reservations", {
        company_id,
        proforma_id: proforma,
        article_code: `${w.tag}A`,
        reserved_qty: 3,
      });
      await syncProformaReservations(db, company_id, proforma);
      expect(await w.q("SELECT id FROM proforma_stock_reservations WHERE proforma_id = $1", [proforma])).toEqual([]);
    }));

  it("remove bales only by a list of unique positive numbers", () =>
    withFactoryWorld(async (w) => {
      const remove = (baleIds: number[]) =>
        db.transaction((tx) =>
          prepareBalesForPhysicalDeletionTx(
            { companyId: w.companyId, baleIds, actorId: w.userId, actorName: w.username, reason: "Lost" },
            tx
          )
        );
      for (const wrong of [[], [0], [4, 4]])
        await expect(remove(wrong)).rejects.toThrow("Provide unique positive bale IDs");
    }));
});

describe("salary advances", () => {
  it("whose deductions exceed the advance are left for review instead of corrected", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const employee = await insert("employees", {
        company_id: w.companyId,
        code: `${w.tag}E`,
        first_name: "Ann",
        last_name: "Clerk",
        join_date: "2026-01-01",
      });
      const advance = await insert("salary_advances", {
        company_id: w.companyId,
        employee_id: employee,
        advance_date: DAY,
        amount: "10",
        remaining_balance: "4",
      });
      await insert("salary_advance_deductions", {
        salary_advance_id: advance,
        payroll_month: DAY,
        deduction_amount: "15",
      });
      await expect(reconcileSalaryAdvanceBalances(w.companyId)).rejects.toThrow(
        "Recorded advance deductions exceed the original advance"
      );
      const [stored] = await w.q("SELECT remaining_balance FROM salary_advances WHERE id = $1", [advance]);
      expect(Number(stored.remaining_balance)).toBe(4);
    }));
});

describe("a spreadsheet upload", () => {
  it("above the import limit is refused with its size limit", async () => {
    const app = express();
    app.post("/upload", gitUpload.single("file"), (_req, res) => {
      res.json({ accepted: true });
    });
    const send = (bytes: number) =>
      request(app)
        .post("/upload")
        .attach("file", Buffer.alloc(bytes, 97), { filename: "in.csv", contentType: "text/csv" });
    expect((await send(10)).body).toEqual({ accepted: true });
    const res = await send(FILE_SIZE_LIMITS.spreadsheetImport + 1);
    expect([res.status, res.body.code]).toEqual([413, "UPLOAD_FILE_TOO_LARGE"]);
  });
});
