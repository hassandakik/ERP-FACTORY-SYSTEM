/**
 * Vouchers after they are saved: a journal whose twin sits in another company,
 * payments and receipts for every kind of account, the paged voucher list, and
 * a stock transfer that is drafted, edited, posted and reopened.
 */
import { describe, expect, it } from "vitest";

import { closeBooks, ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

const erp = { companyType: "erp" } as const;

const linesOf = (w: FactoryWorld, voucher: number) =>
  w.q(
    `SELECT trim_scale(debit_amount)::text AS dr, trim_scale(credit_amount)::text AS cr
     FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
    [voucher]
  );

async function twin(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const other = await insert("companies", { code: `${w.tag}T`, name: `${w.tag} Twin`, company_type: "erp" });
  const account = (name: string) =>
    insert("ledger_accounts", { company_id: other, code: `${w.tag}${name}`, name, account_type: "Cash" });
  const [debit, credit] = [await account("In"), await account("Out")];
  const voucher = await insert("vouchers", {
    company_id: other,
    voucher_number: `${w.tag}-TWIN`,
    voucher_type: "Journal",
    voucher_date: "2026-06-01",
    total_amount: "100",
    currency: "USD",
    optional: false,
  });
  const line = (values: Record<string, unknown>) => insert("voucher_entries", { voucher_id: voucher, ...values });
  return { other, debit, credit, voucher, line };
}

describe("a journal with a twin in another company", () => {
  it("moves the twin by the same ratio, and only for those who may see that company", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledger(w, "1001", "Cash");
      const due = await ledger(w, "1002", "Bank");
      const t = await twin(w);
      await t.line({ ledger_account_id: t.debit, debit_amount: "60", credit_amount: "0" });
      await t.line({ ledger_account_id: t.debit, debit_amount: "40", credit_amount: "0" });
      await t.line({ ledger_account_id: t.credit, debit_amount: "0", credit_amount: "100" });
      const body = (amount: string, extra: object = {}) => ({
        voucherDate: "2026-06-01",
        entries: [
          { type: "DR", accountType: "ledger", accountId: cash, amount },
          { type: "CR", accountType: "ledger", accountId: due, amount },
        ],
        ...extra,
      });
      const created = await ok(w, "post", "/api/vouchers/journal", body("200", { clientRequestId: `${w.tag}-j` }));
      const journal: number = created.voucher.id;
      const link = await insert("inter_company_transfers", {
        from_company_id: w.companyId,
        to_company_id: t.other,
        from_ledger_account_id: cash,
        to_ledger_account_id: t.debit,
        from_voucher_id: journal,
        to_voucher_id: t.voucher,
        amount: "200",
        transfer_date: "2026-06-01",
        transfer_type: "manual",
      });
      const url = `/api/vouchers/${journal}/journal`;
      const refused = await w.agent.patch(url).send(body("300"));
      expect([refused.status, refused.body.message]).toEqual([
        403,
        "This journal has an intercompany counterpart in a company you cannot access; it cannot be edited here.",
      ]);
      await insert("user_company_roles", { user_id: w.userId, company_id: t.other, role: "Admin" });

      await ok(w, "patch", url, body("200", { voucherDate: "2026-06-02" }));
      const linkRow = () =>
        w.q(`SELECT amount::text, transfer_date::text FROM inter_company_transfers WHERE id = $1`, [link]);
      expect(await linkRow()).toEqual([{ amount: "200.00", transfer_date: "2026-06-02" }]);
      expect(await linesOf(w, t.voucher)).toEqual([
        { dr: "60", cr: "0" },
        { dr: "40", cr: "0" },
        { dr: "0", cr: "100" },
      ]);

      await ok(w, "patch", url, body("300"));
      expect(await linkRow()).toEqual([{ amount: "300.00", transfer_date: "2026-06-01" }]);
      expect(await linesOf(w, t.voucher)).toEqual([
        { dr: "90", cr: "0" },
        { dr: "60", cr: "0" },
        { dr: "0", cr: "150" },
      ]);
      expect(await linesOf(w, journal)).toEqual([
        { dr: "300", cr: "0" },
        { dr: "0", cr: "300" },
      ]);

      await w.q(
        `UPDATE voucher_entries SET transaction_currency = 'ZMW', transaction_debit_amount = 1800,
           transaction_credit_amount = 0, base_debit_amount = 90, base_credit_amount = 0,
           historical_exchange_rate = 20, rate_convention = 'TRANSACTION_PER_BASE'
         WHERE voucher_id = $1 AND debit_amount = 90`,
        [t.voucher]
      );
      const mixed = await w.agent.patch(url).send(body("600"));
      expect(mixed.status).toBe(409);
      expect(await linesOf(w, journal)).toEqual([
        { dr: "300", cr: "0" },
        { dr: "0", cr: "300" },
      ]);
      const edit = (id: number, status: number, message: string): Reply => [
        "patch",
        `/api/vouchers/${id}/journal`,
        body("5"),
        status,
        message,
      ];
      await expectReplies(w, [
        edit(MISSING_ID, 404, "Record not found"),
        ["patch", url, { voucherDate: "2026-06-01", entries: [] }, 400],
        ["patch", url, body("0"), 400, "Journal entry 1 amount must be positive"],
      ]);
      await w.q(`UPDATE vouchers SET deleted_at = now() WHERE id = $1`, [t.voucher]);
      await ok(w, "patch", url, body("310"));
      expect(await linkRow()).toEqual([{ amount: "300.00", transfer_date: "2026-06-01" }]);
    }, erp));
});

describe("payments and receipts", () => {
  it("post to every kind of account, are edited in place and listed page by page", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledger(w, "1001", "Cash");
      const rent = await ledger(w, "5001", "Expense");
      const owed = await ledger(w, "1200", "Accounts Receivable");
      const person = (table: string, code: string, extra: object) =>
        insert(table, { company_id: w.companyId, code: `${w.tag}${code}`, ...extra });
      const linked = await person("customers", "C1", { legal_name: "Linked", ledger_account_id: owed });
      const plain = await person("customers", "C2", { legal_name: "Plain" });
      let request = 0;
      const body = (accountType: string, accountId: number, amount: string, extra: object = {}) => ({
        voucherType: "Payment",
        voucherDate: "2026-06-01",
        paymentAccountType: "ledger",
        paymentAccountId: cash,
        entries: [{ accountType, accountId, amount, narration: "x" }],
        notes: "Paid",
        clientRequestId: `${w.tag}-p${(request += 1)}`,
        ...extra,
      });
      const url = "/api/vouchers/payment-receipt";
      const rentPayment = body("ledger", rent, "25");
      const first = await ok(w, "post", url, rentPayment);
      const again = await ok(w, "post", url, rentPayment);
      expect([again.replayed, again.voucher.id]).toEqual([true, first.voucher.id]);
      const receipt = { voucherType: "Receipt" };
      const target = async (values: object) => {
        const { entries } = await ok(w, "post", url, values);
        return entries.map((entry: { customerId: number | null; ledgerAccountId: number | null }) => [
          entry.customerId,
          entry.ledgerAccountId,
        ]);
      };
      expect(await target(body("customer", linked, "70", receipt))).toContainEqual([linked, owed]);
      expect(await target(body("customer", plain, "10", receipt))).toContainEqual([plain, null]);
      expect(await target(body("ledger", owed, "5", receipt))).toContainEqual([linked, owed]);
      const refuse = (accountType: string, id: number, message: string): Reply => [
        "post",
        url,
        body(accountType, id, "5"),
        400,
        message,
      ];
      const payment = `/api/vouchers/${first.voucher.id}/payment-receipt`;
      await expectReplies(w, [
        refuse("ledger", MISSING_ID, `Ledger account ${MISSING_ID} not found in company ${w.companyId}`),
        refuse("customer", MISSING_ID, `Customer ${MISSING_ID} not found in company ${w.companyId}`),
        refuse("landlord", rent, "Unsupported Payment/Receipt account type: landlord"),
        ["post", url, body("ledger", rent, "0"), 400, "Payment/Receipt line 1 amount must be positive"],
        ["patch", payment, body("ledger", rent, "5", { voucherType: "Journal" }), 400],
        ["patch", payment, body("ledger", rent, "zero"), 400],
        ["patch", `/api/vouchers/${MISSING_ID}/payment-receipt`, body("ledger", rent, "5"), 404],
      ]);
      await ok(w, "patch", payment, body("ledger", rent, "40"));
      expect(await linesOf(w, first.voucher.id)).toEqual([
        { dr: "40", cr: "0" },
        { dr: "0", cr: "40" },
      ]);

      const totals = async (query: string) => {
        const page = await ok(w, "get", `/api/vouchers?page=1&startDate=2026-06-01&endDate=2026-06-30&${query}`);
        return page.items.map((row: { totalAmount: string }) => Number(row.totalAmount));
      };
      expect(await totals("voucherType=all&statusFilter=active")).toEqual([5, 10, 70, 40]);
      expect(await totals("sortOrder=asc&voucherType=Receipt")).toEqual([70, 10, 5]);
      expect(await totals("statusFilter=optional")).toEqual([]);
      expect(await totals("minAmount=10&maxAmount=40")).toEqual([10, 40]);
      expect(await totals(`search=${first.voucher.voucherNumber}`)).toEqual([40]);
      expect(await totals("costCenterId=999999")).toEqual([]);
      await expectReplies(w, [["get", "/api/vouchers?page=1&costCenterId=x", null, 400, "Invalid cost center filter"]]);

      await closeBooks(w, "2026-06-30");
      const closed = await w.agent.patch(payment).send(body("ledger", rent, "41"));
      expect(closed.status).toBeGreaterThanOrEqual(400);
      expect(await linesOf(w, first.voucher.id)).toHaveLength(2);
    }, erp));
});

describe("a stock transfer kept as a draft", () => {
  it("moves nothing until it is finalized, and gives the stock back when reopened", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const shop = await insert("locations", { company_id, code: `${w.tag}B`, name: "Shop" });
      const item = await insert("stock_items", { company_id, code: `${w.tag}I`, name: "Shirts", uom: "BALE" });
      const stock = { company_id, stock_item_id: item, location_id: w.locationId };
      await insert("inventory", { ...stock, quantity: "10", average_rate: "4", total_value: "40" });
      const voucher = await insert("vouchers", {
        company_id,
        voucher_number: `${w.tag}-ST`,
        voucher_type: "Stock Transfer",
        voucher_date: "2026-06-01",
        total_amount: "0",
        optional: true,
      });
      const sale = await insert("vouchers", {
        company_id,
        voucher_number: `${w.tag}-X`,
        voucher_type: "Transfer",
        voucher_date: "2026-06-01",
        total_amount: "0",
        optional: true,
      });
      const transfer = await insert("stock_transfer_vouchers", {
        voucher_id: voucher,
        source_location_id: w.locationId,
        destination_location_id: shop,
        inventory_applied: false,
      });
      const onHand = () =>
        w.q(
          `SELECT location_id AS at, trim_scale(quantity)::text AS qty FROM inventory
             WHERE company_id = $1 AND quantity <> 0 ORDER BY location_id`,
          [company_id]
        );
      const url = `/api/vouchers/${voucher}`;
      const lines = (quantity: number, extra: object = {}) => ({
        destinationLocationId: shop,
        sourceLocationId: w.locationId,
        items: [{ stockItemId: item, quantity, rate: 4 }],
        ...extra,
      });
      await expectReplies(w, [
        ["post", `${url}/finalize`, {}, 400, "Stock transfer has no items"],
        ["patch", `${url}/transfer`, { items: [] }, 400, "Invalid stock transfer data"],
        ["patch", `${url}/transfer`, lines(3, { sourceLocationId: undefined }), 400, /Source location is required/],
        ["patch", `${url}/transfer`, lines(3, { destinationLocationId: w.locationId }), 400, /must be different/],
        ["patch", `${url}/transfer`, lines(3, { destinationLocationId: MISSING_ID }), 400, /do not belong/],
        ["patch", `/api/vouchers/${sale}/transfer`, lines(3), 404, "Stock transfer not found"],
        ["patch", "/api/vouchers/0/transfer", lines(3), 400, "Invalid voucher ID"],
        ["post", "/api/vouchers/0/finalize", {}, 400, "Invalid voucher ID"],
        ["post", `/api/stock-transfers/${MISSING_ID}/approve`, {}, 400, "Stock transfer not found"],
      ]);
      await ok(w, "patch", `${url}/transfer`, lines(3, { voucherDate: "2026-06-02", description: "To shop" }));
      expect(await onHand()).toEqual([{ at: w.locationId, qty: "10" }]);
      const flip = { optional: false };
      await expectReplies(w, [["patch", url, flip, 409, /Save this stock transfer as Optional first/]]);
      await ok(w, "post", `${url}/finalize`, {});
      expect(await onHand()).toEqual([
        { at: w.locationId, qty: "7" },
        { at: shop, qty: "3" },
      ]);
      const explicit = { stockItemId: item, sourceLocationId: w.locationId, quantity: 5, rate: 4 };
      const put = `/api/stock-transfers/${transfer}`;
      const saved = await ok(w, "put", put, { destinationLocationId: shop, notes: "More", items: [explicit] });
      expect(saved.transfer).toEqual({ id: transfer, voucherId: voucher, inventoryApplied: true });
      expect(await onHand()).toEqual([
        { at: w.locationId, qty: "5" },
        { at: shop, qty: "5" },
      ]);
      const cashier = await w.agentFor("POS");
      expect((await cashier.patch(url).send({ optional: true })).status).toBe(403);
      await ok(w, "patch", url, { optional: true, voucherDate: "2026-06-03", description: "Again" });
      expect(await onHand()).toEqual([{ at: w.locationId, qty: "10" }]);
      await ok(w, "post", `/api/stock-transfers/${transfer}/approve`, {});
      expect(await onHand()).toHaveLength(2);
      await w.q(`UPDATE vouchers SET deleted_at = now() WHERE id = $1`, [voucher]);
      await expectReplies(w, [
        ["post", `${url}/finalize`, {}, 400, "Deleted stock transfers cannot be finalized"],
        ["put", put, { destinationLocationId: shop, items: [explicit] }, 400],
      ]);
    }, erp));
});
