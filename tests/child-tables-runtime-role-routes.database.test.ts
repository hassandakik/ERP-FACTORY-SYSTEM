/**
 * Pages built on the tables protected by migration 0119, over HTTP while the
 * database session runs as erp_app, the restricted runtime role. A route that
 * reads or writes a child or intercompany table outside the company scope it
 * needs fails here, and another company's rows stay out of reach.
 */
import { describe, expect, it } from "vitest";

import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { confirmSharedCharge, sharedInvoiceDetail } from "../server/services/intercompany/sharedChargeSync";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const asRuntimeRole = (w: FactoryWorld) => w.q("SET LOCAL ROLE erp_app");
const insertInto = (w: FactoryWorld) => rowInserter(w.one);

/** A company with one location, stock item, supplier, container and sale. */
async function stockedCompany(w: FactoryWorld, companyId: number, tag: string) {
  const insert = insertInto(w);
  const locationId = await insert("locations", { company_id: companyId, name: `Shop ${tag}`, code: `${w.tag}${tag}` });
  const itemId = await insert("stock_items", { company_id: companyId, code: `${w.tag}${tag}`, name: tag, uom: "pcs" });
  const supplierId = await insert("suppliers", {
    company_id: companyId,
    code: `${w.tag}${tag}`,
    legal_name: `Mill ${tag}`,
    email: "",
  });
  const containerId = await insert("containers", {
    company_id: companyId,
    container_number: `${w.tag}${tag}`,
    supplier_id: supplierId,
    import_date: "2026-03-01",
  });
  const voucherId = await insert("vouchers", {
    company_id: companyId,
    voucher_number: `${w.tag}${tag}-S`,
    voucher_type: "Sales",
    voucher_date: "2026-03-01",
    total_amount: "30",
    location_id: locationId,
  });
  await insert("sales_items", {
    voucher_id: voucherId,
    stock_item_id: itemId,
    quantity: "2",
    selling_price: "15",
    cost_price: "10",
    total_sales: "30",
    total_cost: "20",
    profit: "10",
  });
  await w.q(
    "INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, 5, 10, 50)",
    [companyId, locationId, itemId]
  );
  return { locationId, itemId, supplierId, containerId, voucherId };
}

/** The signed-in company's records and another company's, seeded before the role switch. */
async function twoCompanies(w: FactoryWorld) {
  const own = await stockedCompany(w, w.companyId, "O");
  const otherId = await insertInto(w)("companies", { code: `${w.tag}X`, name: `${w.tag}X`, company_type: "erp" });
  return { own, other: await stockedCompany(w, otherId, "F"), otherId };
}

describe("pages of the child tables as the restricted runtime role", () => {
  it("saves and reads location prices and a container's items, and refuses another company's", () =>
    withFactoryWorld(
      async (w) => {
        const { own, other } = await twoCompanies(w);
        const insert = insertInto(w);
        const foreignPrice = await insert("stock_item_location_prices", {
          stock_item_id: other.itemId,
          location_id: other.locationId,
          selling_price: "99",
        });
        const foreignItem = await insert("supplier_container_loaded_items", {
          container_id: other.containerId,
          barcode: "FOREIGN",
        });
        await asRuntimeRole(w);

        await ok(w, "post", `/api/stock-items/${own.itemId}/location-prices`, {
          locationId: own.locationId,
          sellingPrice: "17.5",
        });
        const prices = await ok(w, "get", "/api/stock-item-location-prices/all");
        // Only this company's price; not a search for "99", which a timestamp can also contain.
        expect(prices).toHaveLength(1);
        expect(prices).toMatchObject([{ stockItemId: own.itemId, locationId: own.locationId, sellingPrice: "17.50" }]);
        expect((await w.agent.delete(`/api/stock-item-location-prices/${foreignPrice}`)).status).toBe(404);

        const items = `/api/containers/${own.containerId}/loaded-items`;
        await ok(w, "post", items, { barcode: "B1", itemName: "Shirts", qty: 4 });
        expect(await ok(w, "get", items)).toMatchObject([{ barcode: "B1", qty: 4 }]);
        expect((await w.agent.get(`/api/containers/${other.containerId}/loaded-items`)).status).toBe(403);
        const edited = await w.agent.patch(`/api/container-loaded-items/${foreignItem}`).send({ qty: 1 });
        expect(edited.status).toBe(404);
      },
      { companyType: "erp" }
    ));

  it("keeps drafts, sales and stock documents working", () =>
    withFactoryWorld(
      async (w) => {
        const { own, other } = await twoCompanies(w);
        // The same person's draft in another company.
        const foreignDraft = await insertInto(w)("draft_pos_sales", {
          user_id: w.userId,
          location_id: other.locationId,
        });
        await asRuntimeRole(w);

        const draft = await ok(
          w,
          "post",
          "/api/pos/drafts",
          {
            locationId: own.locationId,
            items: [{ stockItemId: own.itemId, quantity: 1, rate: 15, amount: 15 }],
          },
          201
        );
        const drafts = await ok(w, "get", "/api/pos/drafts");
        expect(drafts.map((row: { id: number }) => row.id)).toEqual([draft.id]);
        expect((await ok(w, "get", `/api/pos/drafts/${draft.id}`)).items).toHaveLength(1);
        expect((await w.agent.get(`/api/pos/drafts/${foreignDraft}`)).status).toBe(404);

        expect(await ok(w, "get", `/api/pos/last-sold-prices?locationId=${own.locationId}`)).toEqual({
          [own.itemId]: "15.000000",
        });
        const report = await ok(w, "get", "/api/sales-report/summary?startDate=2026-03-01&endDate=2026-03-31");
        expect(Number(report.totals.totalSales ?? report.totals.sales)).toBe(30);

        const counted = await ok(
          w,
          "post",
          "/api/stock-adjustments",
          {
            voucher: { voucherDate: "2026-03-02", description: "Count" },
            locationId: own.locationId,
            adjustmentType: "Consumption",
            items: [{ stockItemId: own.itemId, quantity: 1, rate: 10 }],
          },
          201
        );
        expect(await ok(w, "get", `/api/stock-adjustments?voucherId=${counted.voucher.id}`)).toMatchObject({
          items: [{ stockItemId: own.itemId }],
        });
      },
      { companyType: "erp" }
    ));

  it("opens a customer order with its bales and saves a charge on it", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["100", "50"]);
      await asRuntimeRole(w);
      const url = `/api/factory/customer-orders/${orderId}`;
      await ok(w, "post", `${url}/charges`, { name: "Freight", amount: "20" });
      const order = await ok(w, "get", url);
      expect(order.bales).toHaveLength(2);
      expect(order.charges).toMatchObject([{ name: "Freight" }]);
    }));

  it("lists an inter-company transfer for either of its companies only", () =>
    withFactoryWorld(
      async (w) => {
        const { otherId } = await twoCompanies(w);
        const insert = insertInto(w);
        const third = await insert("companies", { code: `${w.tag}Y`, name: `${w.tag}Y`, company_type: "erp" });
        const account = (companyId: number) =>
          insert("ledger_accounts", { company_id: companyId, code: `${w.tag}IC`, name: "IC", account_type: "Asset" });
        const [a, b, c] = [await account(w.companyId), await account(otherId), await account(third)];
        const transfer = (from: number, fromAccount: number, to: number, toAccount: number) =>
          insert("inter_company_transfers", {
            from_company_id: from,
            from_ledger_account_id: fromAccount,
            to_company_id: to,
            to_ledger_account_id: toAccount,
            transfer_date: "2026-03-01",
            transfer_type: "cash",
            amount: "10",
          });
        const received = await transfer(otherId, b, w.companyId, a);
        const sent = await transfer(w.companyId, a, third, c);
        await transfer(otherId, b, third, c);
        await asRuntimeRole(w);
        const listed = await ok(w, "get", "/api/inter-company-transfers");
        expect(listed.map((row: { id: number }) => row.id).sort()).toEqual([received, sent].sort());
      },
      { companyType: "erp" }
    ));
});

describe("a shared freight invoice as the restricted runtime role", () => {
  it("shows the buying company every container of the invoice it was granted, and nothing without the grant", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const insert = rowInserter(w.one);
      const trade = await w.trade();
      const otherBuyer = await w.company("Q", "erp");
      // A second buyer's trade on the same invoice; only its rows matter here, not its own purchase flow.
      await w.q("SET LOCAL session_replication_role = replica");
      const relationshipId = await insert("intercompany_relationship_policies", {
        source_company_id: w.sourceCompanyId,
        destination_company_id: otherBuyer,
        relationship_type: "container_trade",
      });
      const containerId = await insert("containers", {
        company_id: w.sourceCompanyId,
        container_number: `${w.tag}Q`,
        import_date: "2026-06-01",
        supplier_id: w.externalSupplierId,
      });
      const otherTrade = await insert("intercompany_trades", {
        relationship_id: relationshipId,
        physical_container_id: containerId,
        source_company_id: w.sourceCompanyId,
        destination_company_id: otherBuyer,
      });
      const invoiceId = await insert("intercompany_shared_charge_invoices", {
        source_company_id: w.sourceCompanyId,
        external_invoice_key: `${w.tag}-INV`,
        charge_type: "freight",
        face_amount: "50.00",
        evidence_reference: "Carrier bill",
        state: "confirmed",
        confirmed_at: "2026-06-02",
        created_by: w.userId,
      });
      for (const tradeId of [trade.tradeId, otherTrade]) {
        await w.q(
          "INSERT INTO intercompany_shared_charge_allocations (invoice_id, trade_id, amount) VALUES ($1, $2, 25)",
          [invoiceId, tradeId]
        );
      }
      await w.q("SET LOCAL session_replication_role = origin");
      await w.q("SET LOCAL ROLE erp_app");
      const buyer = w.identity(w.destinationCompanyId);
      const read = () =>
        runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(w.destinationCompanyId), () =>
          sharedInvoiceDetail(invoiceId, buyer)
        );
      // A grant for its own relationship does not cover the other buyer's.
      await w.q("RESET ROLE");
      const grant = (values: Record<string, unknown>) =>
        insert("intercompany_permission_grants", {
          user_id: w.userId,
          granting_company_id: w.destinationCompanyId,
          relationship_id: w.relationshipId,
          granted_by: w.userId,
          ...values,
        });
      await grant({ scope: "relationship" });
      await w.q("SET LOCAL ROLE erp_app");
      await expect(read()).rejects.toMatchObject({ code: "IC_CHARGE_FORBIDDEN" });

      await w.q("RESET ROLE");
      await grant({ scope: "invoice", invoice_key: `${w.tag}-INV` });
      await w.q("SET LOCAL ROLE erp_app");
      const detail = await read();
      expect(detail.allocations.map((row) => row.containerNumber).sort()).toEqual([`${w.tag}A`, `${w.tag}Q`]);
    }));

  it("is confirmed over two containers, although posting the first pins the transaction to one company", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const trades = [await w.trade("A", "OTW", undefined, "PO"), await w.trade("B", "OTW", undefined, "PO")];
      await w.q("SET LOCAL ROLE erp_app");
      const invoice = await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(w.sourceCompanyId), () =>
        confirmSharedCharge(
          {
            sourceCompanyId: w.sourceCompanyId,
            invoiceKey: `${w.tag}-INV`,
            chargeType: "freight",
            faceAmount: "40.00",
            evidenceReference: "Carrier bill",
            postingDate: "2026-06-10",
            requestKey: `${w.tag}-confirm`,
            reason: "Shared freight",
            allocations: trades.map(({ tradeId }) => ({ tradeId, expectedVersion: 1, amount: "20.00" })),
          },
          w.identity()
        )
      );
      expect(invoice.allocations).toMatchObject(
        trades.map(({ tradeId }) => ({ tradeId, version: 2, amount: "20.00", landedCost: "120.00" }))
      );
    }));
});
