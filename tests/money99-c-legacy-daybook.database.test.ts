/**
 * The unpaged factory daybook reader: which stored rows are shown, which are
 * refreshed from their live source, and what a user limited to own entries
 * sees. The handler is called directly because the paged reader answers the
 * same address in the running app. Everything is rolled back.
 */
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";
import { registerFactoryDaybookRoutes } from "../server/routes/factory/customers-core/factoryDaybookRoutes";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";

const DAY = "2026-03-02";

interface ListedRow {
  id: number;
  txType: string;
  description: string;
  amountCurrency: string;
  amountUsd: string;
  optional: boolean;
  voucherNumber?: string;
}

async function daybook(w: FactoryWorld, query: Record<string, string> = {}) {
  const sent: { status: number; rows: ListedRow[] } = { status: 200, rows: [] };
  const res: Partial<Response> = {
    json: (body: ListedRow[]) => {
      sent.rows = body;
      return res as Response;
    },
  };
  res.status = (code: number) => {
    sent.status = code;
    return res as Response;
  };
  const req: RequestDouble = {
    query: { startDate: DAY, endDate: DAY, ...query },
    headers: {},
    session: { currentCompanyId: w.companyId, userId: w.userId },
  };
  const handler = routeHandler(appWithRoutes(registerFactoryDaybookRoutes), "GET /api/factory/daybook");
  await handler(req as Request, res as Response, () => undefined);
  expect(sent.status).toBe(200);
  const byId = (id: number) => sent.rows.find((row) => row.id === id);
  return { rows: sent.rows, byId };
}

function daybookWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const entry = (txType: string, values: Record<string, unknown> = {}) =>
    insert("factory_daybook_entries", {
      company_id: w.companyId,
      tx_date: DAY,
      tx_type: txType,
      description: "Stored text",
      currency_code: "USD",
      amount_currency: "1.00",
      fx_rate_to_usd: "1",
      amount_usd: "1.00",
      created_by: w.userId,
      ...values,
    });
  const voucher = (values: Record<string, unknown> = {}) =>
    insert("vouchers", {
      company_id: w.companyId,
      voucher_number: `${w.tag}-${randomUUID().slice(0, 8)}`,
      voucher_type: "Payment",
      voucher_date: DAY,
      total_amount: "80.00",
      currency: "USD",
      exchange_rate: "1",
      description: "Live text",
      ...values,
    });
  return { insert, entry, voucher };
}

describe("unpaged factory daybook", () => {
  it("shows the live voucher text and amount, not the text saved with the entry", () =>
    withFactoryWorld(async (w) => {
      const { entry, voucher } = daybookWorld(w);
      const live = await voucher({ optional: true, effective_date: DAY });
      const unnamed = await voucher({ description: null, voucher_number: `${w.tag}-77` });
      const shown = await entry("PAYMENT", { reference_table: "vouchers", reference_id: live });
      const plain = await entry("PAYMENT", { reference_table: "vouchers", reference_id: unnamed });
      const { byId } = await daybook(w);
      expect(byId(shown)).toMatchObject({
        description: "Live text",
        amountCurrency: "80",
        amountUsd: "80",
        optional: true,
        effectiveDate: DAY,
      });
      expect(byId(plain)).toMatchObject({ description: `Payment voucher #${w.tag}-77`, optional: false });
      expect(byId(-live)).toBeUndefined();
    }));

  it("drops an entry whose voucher or source document was deleted", () =>
    withFactoryWorld(async (w) => {
      const { insert, entry, voucher } = daybookWorld(w);
      const gone = await voucher({ deleted_at: new Date("2026-03-03T00:00:00Z") });
      const voided = await entry("PAYMENT", { reference_table: "vouchers", reference_id: gone });
      const customer = await insert("customers", {
        company_id: w.companyId,
        code: `${w.tag}-C`,
        legal_name: "Daybook Customer",
      });
      const order = await insert("customer_orders", {
        company_id: w.companyId,
        customer_id: customer,
        order_date: DAY,
        status: "LOADING",
      });
      const invoice = { reference_table: "customer_orders", reference_id: order };
      const kept = await entry("INVOICE", invoice);
      const orphan = await entry("INVOICE", { reference_table: "customer_orders", reference_id: 2_000_000_000 });
      const { byId } = await daybook(w);
      expect(byId(kept)).toBeDefined();
      expect(byId(orphan)).toBeUndefined();
      expect(byId(voided)).toBeUndefined();
      const again = await entry("INVOICE", invoice);
      const later = await daybook(w);
      expect(later.byId(again)).toBeDefined();
      expect(later.byId(kept)).toBeUndefined();
    }));

  it("lists a voucher that has no daybook entry, by type and currency", () =>
    withFactoryWorld(async (w) => {
      const { voucher } = daybookWorld(w);
      const payment = await voucher();
      const receipt = await voucher({ voucher_type: "Receipt" });
      const kwacha = await voucher({ currency: "ZMW", exchange_rate: "20", total_amount: "100.00" });
      const all = await daybook(w);
      expect(all.byId(-payment)).toMatchObject({ txType: "PAYMENT", description: "Live text", amountUsd: "80" });
      expect(all.byId(-receipt)).toMatchObject({ txType: "RECEIPT" });
      const receipts = await daybook(w, { txType: "RECEIPT" });
      expect(receipts.rows.map((row) => row.id)).toEqual([-receipt]);
      const inKwacha = await daybook(w, { currencyCode: "ZMW" });
      expect(inKwacha.rows.map((row) => row.id)).toEqual([-kwacha]);
      expect((await daybook(w, { txType: "INVOICE" })).rows).toEqual([]);
    }));

  it("values a bale stock entry at production price, whatever amount was saved", () =>
    withFactoryWorld(async (w) => {
      const { insert, entry } = daybookWorld(w);
      const product = (code: string, price: string) =>
        insert("factory_bale_products", {
          company_id: w.companyId,
          code: `${w.tag}${code}`,
          name: code,
          article_code: `${w.tag}${code}`,
          production_price: price,
        });
      const shirts = await product("S", "12.50");
      await product("P", "7.25");
      const bale = (reference: string, productId: number | null, article: string) =>
        insert("factory_bales", {
          company_id: w.companyId,
          bale_code: `${w.tag}${reference}`,
          reference_number: `${w.tag}${reference}`,
          product_id: productId,
          article_code: `${w.tag}${article}`,
          weight_kg: "20",
          status: "IN_STOCK",
        });
      const first = await bale("B1", shirts, "S");
      const second = await bale("B2", null, "P");
      const meta = (ids: string[]) => JSON.stringify({ bales: ids.map((id) => ({ id, weightKg: "20" })) });
      const both = await entry("BALE_STOCK_ENTRY", {
        amount_currency: "999.00",
        meta_json: meta([String(first), String(second), randomUUID()]),
      });
      const shared = await entry("BALE_STOCK_ENTRY", { meta_json: meta([String(first)]) });
      const unreadable = await entry("BALE_STOCK_ENTRY", { amount_currency: "5.00", meta_json: "{not json" });
      const { byId } = await daybook(w);
      expect(byId(both)).toMatchObject({ amountCurrency: "19.75", amountUsd: "19.75" });
      expect(byId(shared)).toMatchObject({ amountCurrency: "12.50" });
      expect(Number(byId(unreadable)?.amountCurrency)).toBe(5);
    }));

  it("names the supplier of offloaded raw stock, only where the text names that container", () =>
    withFactoryWorld(async (w) => {
      const { insert, entry } = daybookWorld(w);
      const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: "Rag Mill" });
      const offloaded = async (number: string, supplierId: number | null) => {
        const container = await insert("factory_containers", {
          company_id: w.companyId,
          container_number: number,
          supplier_id: supplierId,
        });
        return insert("factory_raw_stock", { company_id: w.companyId, container_id: container });
      };
      const known = await offloaded(`${w.tag}-1`, supplier);
      const unnamed = await offloaded(`${w.tag}-2`, null);
      const offload = (stock: number, description: string) =>
        entry("OFFLOAD_RAW_STOCK", { reference_table: "factory_raw_stock", reference_id: stock, description });
      const cases: Array<[number, string, string]> = [
        [known, `Offloaded container ${w.tag}-1: 500 kg`, `Offloaded container ${w.tag}-1 - Rag Mill: 500 kg`],
        [known, `Offloaded container ${w.tag}-1`, `Offloaded container ${w.tag}-1`],
        [known, "Offloaded rags: 500 kg", "Offloaded rags: 500 kg"],
        [unnamed, `Offloaded container ${w.tag}-2: 5 kg`, `Offloaded container ${w.tag}-2: 5 kg`],
      ];
      const ids: number[] = [];
      for (const [stock, text] of cases) ids.push(await offload(stock, text));
      const { byId } = await daybook(w);
      expect(ids.map((id) => byId(id)?.description)).toEqual(cases.map((row) => row[2]));
    }));

  it("limits a user marked own-entries-only to own and unattributed entries", () =>
    withFactoryWorld(async (w) => {
      const { insert, entry, voucher } = daybookWorld(w);
      await insert("factory_user_profiles", {
        company_id: w.companyId,
        user_id: w.userId,
        display_name: "Own entries",
        hidden_cost_fields: ["daybook_own_only"],
      });
      const mine = await entry("MANUAL_NOTE");
      const nobody = await entry("MANUAL_NOTE", { created_by: null });
      const other = await entry("MANUAL_NOTE", { created_by: randomUUID() });
      await voucher();
      const { rows } = await daybook(w);
      const ids = rows.map((row) => row.id);
      expect(ids).toEqual([nobody, mine]);
      expect(ids).not.toContain(other);
    }));
});
