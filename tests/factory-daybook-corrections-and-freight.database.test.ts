/** Correcting the factory daybook, container freight and documents, and relabelling bales. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";
import { closeBooks, ledger } from "./helpers/dispatchFlowFixture";
import { MISSING_ID, call, expectReplies, ok } from "./helpers/routeReplies";

const DAYBOOK = "/api/factory/daybook";
const row = (w: FactoryWorld, table: string, values: object) =>
  rowInserter(w.one)(table, { company_id: w.companyId, ...values });
let seq = 0;

/** A posted two-line voucher of this company. */
async function voucher(
  w: FactoryWorld,
  values: { currency?: string; [key: string]: unknown } = {},
  party: object = {}
) {
  const amount = 100;
  const cash = await ledger(w, `CASH${++seq}`, "Cash");
  const other = await ledger(w, `EXP${seq}`, "Expense");
  const id = await row(w, "vouchers", {
    voucher_number: `${w.tag}V${seq}`,
    voucher_type: "Payment",
    voucher_date: "2026-05-10",
    total_amount: amount,
    ...values,
  });
  const rate = Number(values.exchange_rate ?? 1);
  const line = (debit: number, credit: number, entry: object) =>
    row(w, "voucher_entries", {
      voucher_id: id,
      debit_amount: debit * rate,
      credit_amount: credit * rate,
      base_debit_amount: debit * rate,
      base_credit_amount: credit * rate,
      transaction_currency: values.currency ?? "USD",
      transaction_debit_amount: debit,
      transaction_credit_amount: credit,
      historical_exchange_rate: rate,
      rate_convention: "BASE_PER_TRANSACTION",
      ...entry,
    });
  await line(amount, 0, { ledger_account_id: other, ...party });
  await line(0, amount, { ledger_account_id: cash });
  return id;
}
const read = async (w: FactoryWorld, table: string, columns: string, id: number) =>
  (await w.q(`SELECT ${columns} FROM ${table} WHERE id = $1`, [id]))[0];

/** A trading container: freight charges and documents hang off it. */
async function shipment(w: FactoryWorld) {
  const supplier = await row(w, "suppliers", { code: `${w.tag}S`, legal_name: "Mill", email: "mill@example.test" });
  return row(w, "containers", { container_number: `${w.tag}K`, supplier_id: supplier, import_date: "2026-05-01" });
}

describe("editing a daybook entry", () => {
  it("copies a voucher into the daybook, keeps both in step and records why", () =>
    withFactoryWorld(async (w) => {
      const id = await voucher(w, { voucher_type: "Contra", currency: "EUR", exchange_rate: "1.25" });
      const saved = await ok(w, "put", `${DAYBOOK}/-${id}`, { reason: " moved ", txDate: "2026-05-12" });
      expect(saved).toMatchObject({ txType: "JOURNAL", currencyCode: "EUR", txDate: "2026-05-12", referenceId: id });
      expect(saved.description).toContain("Contra voucher #");
      expect([Number(saved.amountCurrency), Number(saved.amountUsd)]).toEqual([100, 125]);
      expect(await read(w, "vouchers", "voucher_date::text AS date", id)).toEqual({ date: "2026-05-12" });

      const url = `${DAYBOOK}/${saved.id}`;
      await ok(w, "put", url, { reason: "wording", description: "Fuel", currencyCode: "EUR", fxRateToUsd: "1.3" });
      expect(await read(w, "vouchers", "description", id)).toEqual({ description: "Fuel" });
      const edits: { reason: string }[] = await ok(w, "get", `${url}/edits`);
      expect(edits.map((edit) => edit.reason).sort()).toEqual(["moved", "wording"]);
      // Amounts alone never touch the voucher.
      await ok(w, "put", url, { reason: "rate", amountUsd: "130" });
      expect(await read(w, "vouchers", "total_amount::float AS total", id)).toEqual({ total: 100 });
    }));

  it("refuses entries that are locked, missing, another company's or in closed books", () =>
    withFactoryWorld(async (w) => {
      const reason = { reason: "x", txDate: "2026-06-01" };
      const locked = await voucher(w, { source_module: "ERP_MANAGEMENT_REVERSAL" });
      const lockedRow = await row(w, "factory_daybook_entries", {
        tx_date: "2026-05-10",
        tx_type: "PAYMENT",
        description: "Locked",
        reference_table: "vouchers",
        reference_id: locked,
      });
      const bonus = await row(w, "factory_daybook_entries", {
        tx_date: "2026-05-10",
        tx_type: "PRODUCTION_TARGET_BONUS_PAYMENT",
        description: "Bonus",
      });
      const old = await voucher(w, { voucher_date: "2025-03-01" });
      await closeBooks(w, "2025-12-31");
      const elsewhere = await w.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1, 'Other', 'factory') RETURNING id`,
        [`${w.tag}O`]
      );
      const foreign = await row(w, "vouchers", {
        company_id: elsewhere,
        voucher_number: `${w.tag}F`,
        voucher_type: "Payment",
        voucher_date: "2026-05-10",
        total_amount: 5,
      });
      await expectReplies(w, [
        ["put", `${DAYBOOK}/abc`, reason, 400, "Invalid entry ID"],
        ["put", `${DAYBOOK}/${lockedRow}`, { txDate: "2026-06-01" }, 400],
        ["put", `${DAYBOOK}/${lockedRow}`, { reason: " " }, 400, "Edit reason is required"],
        ["put", `${DAYBOOK}/${MISSING_ID}`, reason, 404],
        ["put", `${DAYBOOK}/-${MISSING_ID}`, reason, 404, "Source voucher not found"],
        ["put", `${DAYBOOK}/-${foreign}`, reason, 404, "Source voucher not found"],
        ["put", `${DAYBOOK}/-${locked}`, reason, 409, "reversal is immutable"],
        ["put", `${DAYBOOK}/${lockedRow}`, reason, 409, "reversal is immutable"],
        ["put", `${DAYBOOK}/${bonus}`, reason, 409, "Reverse the payment instead"],
        ["put", `${DAYBOOK}/-${old}`, reason, 409, /closed/i],
      ]);
      const theirs = await row(w, "factory_daybook_entries", {
        company_id: elsewhere,
        tx_date: "2026-05-10",
        tx_type: "MANUAL",
        description: "Theirs",
      });
      await w.q("INSERT INTO factory_daybook_entry_edits (daybook_entry_id, reason) VALUES ($1, 'private')", [theirs]);
      expect(await ok(w, "get", `${DAYBOOK}/${theirs}/edits`)).toEqual([]);
      const clerk = await w.agentFor("Normal User");
      expect((await call({ agent: clerk }, "put", `${DAYBOOK}/${bonus}`, reason)).status).toBe(403);
      expect(await read(w, "vouchers", "voucher_date::text AS date", old)).toEqual({ date: "2025-03-01" });
    }));
});

describe("voiding a daybook voucher", () => {
  const url = (id: number | string) => `${DAYBOOK}/entry/${id}/void`;

  it("puts back the worker advance, payroll or repayment the voucher paid", () =>
    withFactoryWorld(async (w) => {
      const worker = await row(w, "factory_workers", { full_name: "Sam" });
      const cash = await ledger(w, "TILL", "Cash");
      const advance = (date: string, amount: number, left: number) =>
        row(w, "factory_worker_advances", {
          worker_id: worker,
          advance_date: date,
          amount,
          remaining_balance: left,
          fully_paid: left === 0,
          repayment_type: "salary_deduction",
          cash_account_id: cash,
        });
      const older = await advance("2026-01-01", 100, 0);
      const open = await advance("2026-02-01", 50, 50);
      const newest = await advance("2026-03-01", 40, 10);
      const payroll = await row(w, "factory_payrolls", {
        worker_id: worker,
        period_start: "2026-05-01",
        period_end: "2026-05-31",
        status: "PAID",
        advances: 45,
        cash_account_id: cash,
      });
      const left = (id: number) =>
        read(w, "factory_worker_advances", "remaining_balance::float AS left, fully_paid AS done", id);

      const paid = await voucher(w, {
        voucher_number: `PAYMENT-PAY-${payroll}-1`,
        currency: "EUR",
        exchange_rate: "2",
      });
      expect(await ok(w, "delete", url(-paid))).toMatchObject({
        message: "Voucher voided successfully",
        voucherId: paid,
      });
      expect(await read(w, "factory_payrolls", "status, cash_account_id AS cash", payroll)).toEqual({
        status: "DRAFT",
        cash: null,
      });
      // Newest first: 30 of the 45 fits the March advance, the other 15 goes to January.
      expect([await left(newest), await left(open), await left(older)]).toEqual([
        { left: 40, done: false },
        { left: 50, done: false },
        { left: 15, done: false },
      ]);
      const [audit] = await w.q(
        `SELECT amount_usd::float AS usd, currency_code AS currency FROM factory_daybook_entries WHERE company_id = $1 AND tx_type = 'PAYMENT_VOIDED'`,
        [w.companyId]
      );
      expect(audit).toEqual({ usd: 200, currency: "EUR" });

      const handed = await voucher(w, { voucher_number: `PAYMENT-ADV-${older}-1` });
      await ok(w, "delete", url(-handed));
      expect(await read(w, "factory_worker_advances", "cash_account_id AS cash", older)).toEqual({ cash: null });

      const repayment = await row(w, "factory_advance_repayments", {
        advance_id: older,
        worker_id: worker,
        amount: 5,
        repayment_date: "2026-05-02",
      });
      const received = await voucher(w, { voucher_number: `RECEIPT-REPAY-${repayment}-1`, voucher_type: "Receipt" });
      await ok(w, "delete", url(-received));
      expect(await left(older)).toEqual({ left: 20, done: false });
      const orphan = await voucher(w, { voucher_number: `RECEIPT-REPAY-${MISSING_ID}-1`, voucher_type: "Receipt" });
      await ok(w, "delete", url(-orphan));
      const lost = await voucher(w, { voucher_number: `PAYMENT-PAY-${MISSING_ID}-1` });
      await ok(w, "delete", url(-lost));
    }));

  it("reverses an employee withdrawal and its totals", () =>
    withFactoryWorld(async (w) => {
      const employee = await row(w, "employees", {
        code: `${w.tag}E`,
        first_name: "Ada",
        last_name: "L",
        join_date: "2026-01-01",
        current_balance: 20,
        total_deposits: 150,
        total_withdrawals: 130,
      });
      const party = { employee_id: employee, ledger_account_id: null };
      const id = await voucher(w, { voucher_number: "EMP-WD-1" }, party);
      const entry = await row(w, "factory_daybook_entries", {
        tx_date: "2026-05-10",
        tx_type: "PAYMENT",
        description: "Withdrawal",
        reference_table: "vouchers",
        reference_id: id,
      });
      await ok(w, "delete", url(entry));
      const money =
        "current_balance::float AS balance, total_deposits::float AS paid, total_withdrawals::float AS taken";
      expect(await read(w, "employees", money, employee)).toEqual({ balance: 120, paid: 150, taken: 30 });
      expect(await read(w, "factory_daybook_entries", "id", entry)).toBeUndefined();
      const plain = await voucher(w, { voucher_number: "OTHER-1" }, party);
      await ok(w, "delete", url(-plain));
      expect(await read(w, "employees", money, employee)).toEqual({ balance: 120, paid: 150, taken: 30 });
    }));

  it("refuses what is not a daybook voucher", () =>
    withFactoryWorld(async (w) => {
      const sale = await voucher(w, { voucher_type: "Sales" });
      const locked = await voucher(w, { source_module: "ERP_MANAGEMENT_SOURCE_CORRECTION" });
      const note = await row(w, "factory_daybook_entries", {
        tx_date: "2026-05-10",
        tx_type: "NOTE",
        description: "x",
      });
      await expectReplies(w, [
        ["delete", url("abc"), null, 400, "Invalid entry ID"],
        ["delete", url(MISSING_ID), null, 404, "not found"],
        ["delete", url(-MISSING_ID), null, 404, "already voided"],
        ["delete", url(note), null, 400, "not voucher-backed"],
        ["delete", url(-sale), null, 400, "Cannot void Sales vouchers"],
        ["delete", url(-locked), null, 409, "immutable"],
      ]);
      await w.setRole("Manager");
      await expectReplies(w, [["delete", url(-sale), null, 403]]);
    }));
});

describe("container freight and documents", () => {
  it("follows the payments of each freight charge from unpaid to paid and back", () =>
    withFactoryWorld(async (w) => {
      const container = await shipment(w);
      const add = `/api/factory/containers/${container}/freight`;
      const free = await ok(w, "post", add, {});
      await ok(w, "delete", `${add}/${free.id}`, { txDate: "2026-05-01" });
      const charge = await ok(w, "post", add, { freightAmount: "100", vendorName: "Seaway", currency: "EUR" });
      const payments = `/api/factory/freight/${charge.id}/payments`;
      const freight = async () => (await read(w, "container_freight", "status", charge.id))?.status;
      const pay = async (amount: string) => {
        await ok(w, "post", payments, { amount, paymentDate: "2026-05-02" });
        const [last] = await w.q<{ id: number }>(
          `SELECT MAX(id) AS id FROM container_freight_payments WHERE container_freight_id = $1`,
          [charge.id]
        );
        return last.id;
      };
      const none = await pay("0");
      expect(await freight()).toBe("UNPAID");
      const half = await pay("50");
      expect(await freight()).toBe("PARTIAL");
      const rest = await pay("50");
      expect(await freight()).toBe("PAID");
      await ok(w, "delete", `${payments}/${none}`);
      expect(await freight()).toBe("PAID");
      await ok(w, "delete", `${payments}/${rest}`);
      expect(await freight()).toBe("PARTIAL");
      await ok(w, "delete", `${payments}/${half}`, { txDate: "2026-05-03" });
      expect(await freight()).toBe("UNPAID");
      const lines = await w.q<{ d: string }>(
        `SELECT description AS d FROM factory_daybook_entries WHERE company_id = $1 AND tx_type = 'FREIGHT_ADD' ORDER BY id`,
        [w.companyId]
      );
      expect(lines.map((line) => line.d)).toEqual([
        `Added freight charge USD 0.00 for container #${container}`,
        `Added freight charge EUR 100.00 for container #${container} (Seaway)`,
      ]);
      await expectReplies(w, [
        ["post", `/api/factory/containers/${MISSING_ID}/freight`, {}, 403],
        ["delete", `${payments}/${half}`, null, 404, "Payment not found"],
        ["post", `/api/factory/freight/${MISSING_ID}/payments`, { amount: 1, paymentDate: "2026-05-02" }, 403],
      ]);
    }));

  it("serves a stored document only to its company and names the download safely", () =>
    withFactoryWorld(async (w) => {
      const type = await w.one(
        `INSERT INTO container_document_types (code, label) VALUES ($1, 'Packing list') RETURNING id`,
        [`${w.tag}T`]
      );
      const container = await shipment(w);
      const doc = (name: string, extra: object = {}) =>
        row(w, "container_documents", {
          container_id: container,
          doc_type_id: type,
          storage_key: `container-docs/${w.tag}-${name}`,
          file_name: name,
          file_data: Buffer.from(`body of ${name}`).toString("base64"),
          ...extra,
        });
      await doc("a.pdf", { mime_type: "application/pdf" });
      await doc("b.bin");
      await doc("old.pdf", { file_data: null });
      const elsewhere = await w.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1, 'Other', 'factory') RETURNING id`,
        [`${w.tag}O`]
      );
      await doc("c.pdf", { company_id: elsewhere });
      const get = (name: string) => w.agent.get(`/api/factory/uploads/container-docs/${name}`).buffer(true);
      const pdf = await get(`${w.tag}-a.pdf`);
      expect(pdf.headers["content-disposition"]).toMatch(/^attachment;.*a\.pdf/);
      const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      await doc("p.png", { mime_type: "image/png", file_data: png });
      const picture = await get(`${w.tag}-p.png`);
      expect(picture.headers["content-type"]).toBe("image/png");
      expect(Buffer.from(pdf.body).toString()).toBe("body of a.pdf");
      const binary = await get(`${w.tag}-b.bin`);
      expect(binary.headers["content-type"]).toContain("application/octet-stream");
      expect(binary.headers["content-disposition"]).toMatch(/^attachment;/);
      expect((await get(`${w.tag}-old.pdf`)).status).toBe(404);
      expect((await get(`${w.tag}-c.pdf`)).status).toBe(404);
    }));
});

describe("relabelling bales", () => {
  it("gives new references in order, continues the sequence and refuses missing or replaced ones", () =>
    withFactoryWorld(async (w) => {
      const APPLY = "/api/factory/bales/relabel/apply";
      const bale = (ref: string, extra: object = {}) => row(w, "factory_bales", { reference_number: ref, ...extra });
      await bale("111", { product_name: "Jeans", article_code: "JN", weight_kg: 25 });
      await bale("112");
      await bale("113", { article_code: "ONLY-CODE" });
      const rows = (...refs: string[]) => ({ rows: refs.map((currentRef) => ({ currentRef })) });
      const first = await ok(w, "post", APPLY, rows("111", " ", "112"));
      const labels = JSON.stringify(first);
      expect(labels).toContain("Jeans");
      expect(labels).toContain("Unknown");
      await ok(w, "post", APPLY, rows("113"));
      const refs = (
        await w.q<{ r: string }>(`SELECT reference_number AS r FROM factory_bales WHERE company_id = $1 ORDER BY id`, [
          w.companyId,
        ])
      ).map((b) => Number(b.r.replace(/\D/g, "")));
      expect(refs).toEqual([refs[0], refs[0] + 1, refs[0] + 2]);
      expect(refs[0]).toBeGreaterThanOrEqual(300000);
      await expectReplies(w, [
        ["post", APPLY, rows("999"), 404, "Bales not found: 999"],
        ["post", APPLY, rows("111"), 409, "already relabelled: 111"],
        ["post", APPLY, rows("5", "5"), 400, "Duplicate in upload: 5"],
        ["post", APPLY, rows(" "), 400, "No valid rows"],
        ["post", APPLY, { rows: [] }, 400, "rows array is required"],
      ]);
      const sessions = await ok(w, "get", "/api/factory/bales/relabel/sessions");
      expect(JSON.stringify(sessions)).toContain("ONLY-CODE");
    }));
});
