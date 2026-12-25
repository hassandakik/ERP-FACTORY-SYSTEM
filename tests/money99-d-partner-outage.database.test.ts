/** Partner, rental and retail pages and saves met by a failing query: the caller hears about it and nothing is stored. */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { ledgerOf } from "./helpers/money99aVoucher";
import { expectFailures, rowCounts } from "./helpers/money99dOutage";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("a partner company met by a failing database", () => {
  it("gets no empty stock list and no half-made container", () =>
    withFactoryWorld(
      async (w) => {
        const tables = ["vouchers", "sp_containers", "sp_stock_movements"] as const;
        const before = await rowCounts(w, tables);
        const pair = (what: string) => `get /api/sp/golden-coast/${what}/readiness` as const;
        await expectFailures(w, [
          { request: "get /api/sp/containers", statement: /sp_containers/ },
          { request: "get /api/sp/stock", statement: /sp_stock_movements/ },
          { request: "get /api/sp/stock/all", statement: /sp_stock_movements/ },
          { request: "get /api/sp/opening-stock", statement: /sp_stock_movements/ },
          { request: "get /api/sp/parent-agents", statement: /agent_accounts/ },
          { request: "get /api/sp/reconciliation/offloads", statement: /sp_offload/ },
          { request: "get /api/sp/reconciliation/charges", statement: /sp_offload/ },
          { request: pair("phase7/sales-cash-transfer"), statement: /ledger_accounts/ },
          { request: pair("phase8/container-offload"), statement: /FROM sp_containers/ },
          { request: pair("equity-sales-cash-settlement"), statement: /ledger_accounts/ },
        ]);
        expect(await rowCounts(w, tables)).toEqual(before);
      },
      { companyType: "supplier_partner" }
    ));
});

describe("a rental company met by a failing database", () => {
  it("accrues, posts and deletes nothing", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const own = { company_id: w.companyId, module: "PROPERTIES" };
        const cash = await ledgerOf(w, "TILL", "Cash");
        const unit = await insert("property_units", {
          ...own,
          unit_number: `${w.tag}U`,
          unit_type: "WAREHOUSE",
          location_group: "Main",
        });
        const contract = await insert("property_contracts", {
          ...own,
          unit_id: unit,
          tenant_name: "Tenant",
          start_date: "2026-01-01",
          rental_amount: 100,
        });
        const payment = await insert("property_payments", {
          ...own,
          contract_id: contract,
          unit_id: unit,
          cash_account_id: cash,
          amount: 100,
          payment_date: "2026-03-10",
          for_year: 2026,
          for_month: 3,
          payment_group_id: `${w.tag}G`,
          posting_status: "SCHEDULED",
        });
        const tables = ["vouchers", "property_payments"] as const;
        const before = await rowCounts(w, tables);
        const at = "/api/properties/rental";
        await expectFailures(w, [
          { request: `post ${at}/accrue`, statement: /property_/ },
          { request: `post ${at}/payments/post-scheduled`, statement: /property_/ },
          { request: `delete ${at}/payments/${payment}`, statement: /property_payments/, reply: "refused" },
          {
            request: `post ${at}/cashbox/ensure`,
            statement: /insert into "ledger_accounts"/,
            reply: [500, "Could not create the Properties cashbox without changing existing accounts."],
          },
          { request: `post /api/properties/repair/reallocate-payments/${contract}`, statement: /property_payments/ },
        ]);
        expect(await rowCounts(w, tables)).toEqual(before);
      },
      { companyType: "properties" }
    ));
});

describe("a retail shop met by a failing database", () => {
  it("is not shown an empty stock history", () =>
    withFactoryWorld(
      async (w) => {
        await expectFailures(w, [
          { request: "get /api/pos/retail/transfers/workflow", statement: /retail_stock_operations/, reply: "refused" },
          { request: "get /api/retail/variants/1/movements", statement: /retail_stock_movements/, reply: "refused" },
          { request: "get /api/retail/stock/lookup?barcode=1", statement: /retail_/, reply: "refused" },
        ]);
      },
      { companyType: "retail" }
    ));
});
