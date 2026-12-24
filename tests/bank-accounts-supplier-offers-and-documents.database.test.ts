/**
 * Bank accounts that keep their history, supplier proformas with their lines
 * and destination, and container documents served back to their own company.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

const erp = { companyType: "erp" } as const;

describe("bank accounts", () => {
  it("change ledger, code and opening only while nothing is posted, and every change is audited", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const bank = (code: string, extra: object = {}) =>
        insert("bank_accounts", {
          company_id: w.companyId,
          code: `${w.tag}${code}`,
          name: code,
          bank_name: "First",
          account_number: "1",
          ...extra,
        });
      const [main, spare] = [await bank("Main"), await bank("Spare")];
      const cash = await ledger(w, "1001", "Cash");
      const rent = await ledger(w, "5001", "Expense");
      const url = `/api/bank-accounts/${main}`;
      const put = (body: object, status: number, message: string): Reply => ["put", url, body, status, message];
      await expectReplies(w, [
        put({ openingBalance: "5" }, 400, "Opening balance requires Dr/Cr side"),
        put({ openingBalanceSide: "Dr" }, 400, "Dr/Cr side requires opening balance amount"),
        put({ code: `${w.tag}Spare` }, 400, "Bank account code already exists in this company"),
        put({ linkedLedgerId: MISSING_ID }, 400, "Linked ledger account not found"),
        put({ linkedLedgerId: rent }, 400, "Linked ledger must be Bank or Cash type. Found: Expense"),
        ["put", `/api/bank-accounts/${MISSING_ID}`, { name: "x" }, 404],
        ["delete", `/api/bank-accounts/${MISSING_ID}`, null, 404],
      ]);
      const opened = { linkedLedgerId: cash, code: `${w.tag}M2`, openingBalance: "5", openingBalanceSide: "Dr" };
      expect(await ok(w, "put", url, opened)).toMatchObject({ linkedLedgerId: cash, code: `${w.tag}M2` });
      await expectReplies(w, [["delete", url, null, 409]]);
      await ok(w, "put", url, { openingBalance: "0" });
      await ok(w, "post", "/api/vouchers/journal", {
        voucherDate: "2026-06-01",
        entries: [
          { type: "DR", accountType: "ledger", accountId: rent, amount: "3" },
          { type: "CR", accountType: "ledger", accountId: cash, amount: "3" },
        ],
      });
      await expectReplies(w, [
        put({ linkedLedgerId: null }, 409, ""),
        ["delete", url, null, 409, "Cannot delete bank account: 1 voucher entries exist"],
        ["delete", `/api/bank-accounts/${spare}`, null, 204],
      ]);
      const audited = await w.q(
        `SELECT action, record_id AS id FROM audit_log WHERE company_id = $1 AND table_name = 'bank_accounts' ORDER BY id`,
        [w.companyId]
      );
      expect(audited).toMatchObject([
        { action: "update", id: main },
        { action: "update", id: main },
        { action: "delete", id: spare },
      ]);
    }, erp));
});

describe("supplier proformas", () => {
  it("move to a linked company, keep their star's destination and edit line by line", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company = (code: string, extra: object = {}) =>
        insert("companies", { code: `${w.tag}${code}`, name: `${w.tag}${code}`, ...extra });
      const branch = await company("B", { parent_company_id: w.companyId });
      const stranger = await company("S");
      const supplier = (company_id: number) =>
        insert("suppliers", { company_id, code: `${w.tag}S`, legal_name: "Baler", email: "b@example.test" });
      for (const company_id of [branch, stranger]) {
        await insert("user_company_roles", { user_id: w.userId, company_id, role: "Admin" });
      }
      const [ours, theirs] = [await supplier(w.companyId), await supplier(stranger)];
      const offer = (company_id: number, supplier_id: number, extra: object = {}) =>
        insert("supplier_proformas", { company_id, supplier_id, reference: "P1", ...extra });
      const mine = await offer(w.companyId, ours, { is_starred: true });
      const foreign = await offer(stranger, theirs);
      const foreignLine = await insert("supplier_proforma_lines", {
        proforma_id: foreign,
        barcode: "Z",
        item_name: "Z",
      });
      const base = `/api/suppliers/${ours}/proformas`;
      const url = `${base}/${mine}`;
      await expectReplies(w, [
        ["patch", url, { destinationCompanyId: "x" }, 400, "destinationCompanyId must be a positive integer"],
        ["patch", url, { destinationCompanyId: stranger }, 403, "Destination not linked to company"],
        ["patch", url, { destinationCompanyId: branch }, 409, "Unstar this proforma before changing its destination"],
        ["patch", url, { destinationCompanyId: w.companyId }, 200],
        ["patch", `${base}/${MISSING_ID}`, { notes: "x" }, 404],
        ["post", `${base}/${foreign}/lines`, { itemName: "x" }, 403, "Access denied"],
        ["patch", `/api/supplier-proforma-lines/${foreignLine}`, { qty: 1 }, 403, "Access denied"],
        ["delete", `/api/supplier-proforma-lines/${foreignLine}`, null, 403, "Access denied"],
        ["patch", `/api/supplier-proforma-lines/${MISSING_ID}`, { qty: 1 }, 404, "Line not found"],
        ["delete", `/api/supplier-proforma-lines/${MISSING_ID}`, null, 404, "Line not found"],
      ]);
      await w.q(`UPDATE supplier_proformas SET is_starred = false WHERE id = $1`, [mine]);
      const edit = { destinationCompanyId: String(branch), reference: "P2", notes: "Soon" };
      expect(await ok(w, "patch", url, edit)).toMatchObject({ ...edit, destinationCompanyId: branch });
      const empty = await ok(w, "post", `${url}/lines`, {});
      expect([empty.barcode, empty.itemName, Number(empty.qty), Number(empty.pricePerBale)]).toEqual(["", "", 0, 0]);
      const line = `/api/supplier-proforma-lines/${empty.id}`;
      const full = { barcode: "B1", itemName: "Shirts", qty: "4", weightPerBale: "45", pricePerBale: "80" };
      const saved = await ok(w, "patch", line, full);
      expect([saved.itemName, Number(saved.qty), Number(saved.weightPerBale), Number(saved.pricePerBale)]).toEqual([
        "Shirts",
        4,
        45,
        80,
      ]);
      expect(Number((await ok(w, "patch", line, { qty: "many" })).qty)).toBe(0);
      await ok(w, "delete", line);
      expect(await w.q(`SELECT id FROM supplier_proforma_lines WHERE proforma_id = $1`, [mine])).toEqual([]);
    }, erp));
});

describe("container documents", () => {
  it("are always downloads, and stay inside their company", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("suppliers", {
        company_id: w.companyId,
        code: `${w.tag}S`,
        legal_name: "Baler",
        email: "b@example.test",
      });
      const container = await insert("containers", {
        supplier_id: supplier,
        company_id: w.companyId,
        container_number: "C1",
        import_date: "2026-06-01",
      });
      const type = await insert("container_document_types", {
        company_id: w.companyId,
        code: "INV",
        label: "Invoice",
      });
      const other = await insert("companies", { code: `${w.tag}O`, name: `${w.tag}O` });
      const file = (name: string, extra: object = {}) =>
        insert("container_documents", {
          company_id: w.companyId,
          container_id: container,
          doc_type_id: type,
          file_name: name,
          storage_key: `container-docs/${w.tag}-${name}`,
          file_data: Buffer.from("hello").toString("base64"),
          ...extra,
        });
      await file("a.pdf", { mime_type: "application/pdf" });
      await file("b.png", { mime_type: "image/png" });
      await file("c.bin", { mime_type: null });
      await file("d.txt", { file_data: null });
      await file("e.txt", { company_id: other });
      const open = async (name: string) => {
        const res = await w.agent.get(`/api/factory/uploads/container-docs/${w.tag}-${name}`);
        return [res.status, String(res.headers["content-disposition"] ?? "").split(";")[0]];
      };
      expect(await open("a.pdf")).toEqual([200, "attachment"]);
      expect(await open("b.png")).toEqual([200, "attachment"]);
      expect(await open("c.bin")).toEqual([200, "attachment"]);
      expect((await open("d.txt"))[0]).toBe(404);
      expect(await open("e.txt")).toEqual([404, ""]);
      expect(await open("f.txt")).toEqual([404, ""]);
      await expectReplies(w, [["get", "/api/factory/uploads/container-docs/..%2Fsecret", null, 404, "Not found"]]);
    }));
});
