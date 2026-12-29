/**
 * Daybook edits, end of production and the bale status repair keep using the Factory
 * company while another tab has an ERP company open; the stock item list, voucher
 * finalizing and the ERP agent balance use the ERP company.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { openErpCompany } from "./helpers/openErpCompany";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

describe("the company used by daybook, production and voucher addresses", () => {
  it("edits and deletes only the Factory company's daybook entries", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const entry = (company_id: number) =>
        rowInserter(w.one)("factory_daybook_entries", {
          company_id,
          tx_date: "2026-01-05",
          tx_type: "NOTE",
          description: "Before",
        });
      const ours = await entry(w.companyId);
      const theirs = await entry(erpId);

      const edit = { description: "After", reason: "Typing mistake" };
      await expectReplies(w, [
        ["put", `/api/factory/daybook/${theirs}`, edit, 404, "not found"],
        ["delete", `/api/factory/daybook/entry/${theirs}`, null, 404, "Entry not found"],
      ]);
      await ok(w, "put", `/api/factory/daybook/${ours}`, edit);
      const rows = await w.q<{ description: string }>(
        `SELECT description FROM factory_daybook_entries WHERE id = ANY($1) ORDER BY id`,
        [[ours, theirs]]
      );
      expect(rows.map((row) => row.description)).toEqual(["After", "Before"]);
    }));

  it("shows the Factory company's production session and repairs only its orders", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const insert = rowInserter(w.one);
      for (const company_id of [w.companyId, erpId])
        await insert("factory_production_sessions", { company_id, session_date: "2026-01-05" });
      const session = await ok(w, "get", "/api/factory/stock-entry/production-session?date=2026-01-05");
      expect(session).toMatchObject({ companyId: w.companyId });

      const customer_id = await insert("customers", { company_id: erpId, code: "CU", legal_name: "Buyer" });
      const order = await insert("customer_orders", {
        company_id: erpId,
        customer_id,
        order_date: "2026-01-05",
        status: "FINALIZED",
        invoice_number: "INV-1",
      });
      await expectReplies(w, [
        ["post", `/api/factory/customer-orders/${order}/force-sync-bale-status`, null, 404, "Order not found"],
      ]);
    }));

  it("lists the ERP company's stock items and finalizes only its vouchers", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const insert = rowInserter(w.one);
      const item = (company_id: number) =>
        insert("stock_items", { company_id, code: `${w.tag}${company_id}`, name: "Item", uom: "PCS" });
      await item(w.companyId);
      const ours = await item(erpId);
      const list = await ok(w, "get", "/api/stock-items");
      expect(list.map((row: { id: number }) => row.id)).toEqual([ours]);

      const theirs = await insert("vouchers", {
        company_id: w.companyId,
        voucher_type: "Journal",
        voucher_number: `${w.tag}V`,
        voucher_date: "2026-01-05",
        total_amount: "0",
        optional: true,
      });
      const refused = await w.agent.post(`/api/vouchers/${theirs}/finalize`).send({});
      expect([403, 404]).toContain(refused.status);
      const [kept] = await w.q<{ optional: boolean }>(`SELECT optional FROM vouchers WHERE id = $1`, [theirs]);
      expect(kept.optional).toBe(true);
    }));
});
