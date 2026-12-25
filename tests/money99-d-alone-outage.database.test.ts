/** Pages and saves that report a failing query themselves, asked without the routes that normally answer first. */
import type { Express } from "express";
import { describe, expect, it, vi } from "vitest";

import { requireAuth } from "../server/auth";
import { registerFactoryContainerListRoutes } from "../server/routes/factory/containers/list";
import { registerRawStockReceiptRoutes } from "../server/routes/factory/raw-stock/rawStockReceiptRoutes";
import { registerHistoricalReplayRoutesV4 } from "../server/routes/factory/raw-stock/registerHistoricalReplayRoutesV4";
import { registerPostOffloadChargeRoutes } from "../server/routes/factory/raw-stock/registerPostOffloadChargeRoutes";
import { registerPostOffloadChargeUpdateRoute } from "../server/routes/factory/raw-stock/registerPostOffloadChargeUpdateRoute";
import { registerRawStockAdjustmentCreateRoute } from "../server/routes/factory/raw-stock/registerRawStockAdjustmentCreateRoute";
import { registerLedgerAccountReadRoutes } from "../server/routes/ledger/reads";
import { registerCentralFactoryPayrollGenerationRoute } from "../server/routes/payroll/centralFactoryPayrollGenerationRoute";
import { registerCentralRentalPaymentDeletionRoute } from "../server/routes/rental/centralRentalPaymentDeletionRoute";
import { registerSpContainerImportValidateRoutes } from "../server/routes/sp/container/registerSpContainerImportValidateRoutes";
import { registerSpContainerUpdateRoutes } from "../server/routes/sp/container/registerSpContainerUpdateRoutes";
import { registerSpOpeningStockRoutes } from "../server/routes/sp/spOpeningStockRoutes";
import { registerStockItemDetailRoutes } from "../server/routes/stock/groups-items/item-detail";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { stockRows } from "./helpers/money99bStock";
import { repliesAlone, type AloneReply } from "./helpers/money99dAlone";
import { rowCounts } from "./helpers/money99dOutage";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";

type Register = (app: Express) => void;

/** The status each request answers while its statement fails. */
async function statusWhileFailing(
  w: FactoryWorld,
  requests: [register: Register, method: "get" | "post" | "patch", url: string, body: object, statement: RegExp][]
) {
  const statuses: number[] = [];
  for (const [register, method, url, body, statement] of requests) {
    const sent = routeAlone(w, register)[method](url);
    const res = await whileFailing(w, statement, () => (method === "get" ? sent : sent.send(body)));
    statuses.push(res.status);
  }
  return statuses;
}

/** While `work` runs, statements matching `statement` are refused with this database code or status. */
async function whileRefusing<T>(w: FactoryWorld, statement: RegExp, refusal: object, work: () => PromiseLike<T>) {
  const send = w.client.query.bind(w.client);
  const spy = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
    const [first] = args;
    const text = typeof first === "string" ? first : Reflect.get(Object(first), "text");
    if (!statement.test(String(text))) return Reflect.apply(send, w.client, args);
    return Promise.reject(Object.assign(new Error("refused"), refusal));
  });
  try {
    return await work();
  } finally {
    spy.mockRestore();
  }
}

describe("a failing database", () => {
  it("is an error on the account, item, container and cost replay pages, never an empty answer", () =>
    withFactoryWorld(async (w) => {
      const statuses = await statusWhileFailing(w, [
        [registerLedgerAccountReadRoutes, "get", "/api/ledger-accounts/1", {}, /"ledger_accounts"/],
        [registerStockItemDetailRoutes, "get", "/api/stock-items/1", {}, /"stock_items"/],
        [registerFactoryContainerListRoutes, "get", "/api/factory/containers/1", {}, /"factory_containers"/],
        [registerHistoricalReplayRoutesV4, "get", "/api/factory/raw-stock/recalc/historical-replay", {}, /factory_/],
      ]);
      expect(statuses).toEqual([500, 500, 500, 500]);
    }));

  it("that cannot give the exchange rate stops every raw stock change that needs one", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("factory_suppliers", {
        company_id: w.companyId,
        name: "Rags",
        current_raw_material_cost_per_kg_usd: "2",
      });
      const container = await insert("factory_containers", {
        company_id: w.companyId,
        container_number: `${w.tag}C`,
        supplier_id: supplier,
        status: "OFFLOADED",
      });
      await insert("factory_raw_stock", { company_id: w.companyId, container_id: container, received_kg: "100" });
      const tables = ["factory_raw_stock", "factory_daybook_entries", "vouchers"] as const;
      const before = await rowCounts(w, tables);
      const euro = { currencyCode: "EUR", costPerKg: 2, kg: 5, supplierId: supplier };
      const charge = { description: "Handling", amount: 5, currencyCode: "EUR", supplierId: supplier };
      const charges = `/api/factory/containers/${container}/post-offload-charges`;
      const statuses = await statusWhileFailing(w, [
        [
          registerRawStockReceiptRoutes,
          "post",
          "/api/factory/raw-stock/deduct-received",
          { ...euro, txDate: DAY },
          /factory_fx_rates/,
        ],
        [
          registerRawStockAdjustmentCreateRoute,
          "post",
          "/api/factory/raw-stock/adjustment",
          { ...euro, type: "ADD", date: DAY, createVoucher: true },
          /factory_fx_rates/,
        ],
        [registerPostOffloadChargeRoutes, "post", charges, { charges: [charge], txDate: DAY }, /factory_fx_rates/],
        [registerPostOffloadChargeUpdateRoute, "patch", `${charges}/1`, { ...charge, txDate: DAY }, /factory_fx_rates/],
      ]);
      for (const status of statuses) expect(status).toBeGreaterThanOrEqual(400);
      expect(await rowCounts(w, tables)).toEqual(before);
    }));

  it("is an error for a partner's opening stock and container sheet, and nothing is counted", () =>
    withFactoryWorld(
      async (w) => {
        const item = await (await stockRows(w)).item("Bale");
        const opening = {
          articleCode: "A",
          stockItemId: item,
          qty: 1,
          baseUnitCostUsd: 1,
          finalUnitCostUsd: 1,
          confirmation: "POST SP OPENING STOCK",
          reason: "First stock count",
          locationId: w.locationId,
        };
        const stock = await whileFailing(w, /ledger_accounts|sp_stock/, () =>
          routeAlone(w, registerSpOpeningStockRoutes)
            .post("/api/sp/opening-stock")
            .set("Idempotency-Key", `${w.tag}-opening-1`)
            .send(opening)
        );
        expect(stock.status, stock.text).toBe(500);
        const sheet = { invoiceNumber: "I", invoiceDate: DAY, lines: [] };
        const url = "/api/sp/containers/import-excel/validate";
        expect(
          await statusWhileFailing(w, [[registerSpContainerImportValidateRoutes, "post", url, sheet, /companies/]])
        ).toEqual([500]);
        expect(await rowCounts(w, ["sp_stock_movements", "vouchers"])).toEqual({ sp_stock_movements: 0, vouchers: 0 });
      },
      { companyType: "supplier_partner" }
    ));
});

describe("a lost race reported by the database", () => {
  it("asks the user to run the payroll again", () =>
    withFactoryWorld(async (w) => {
      const payroll = await whileRefusing(w, /factory_payroll|employees|advisory/, { code: "40001" }, () =>
        routeAlone(w, (app) => registerCentralFactoryPayrollGenerationRoute(app, requireAuth))
          .post("/api/factory/payroll/generate")
          .send({ startDate: "2026-05-01", endDate: "2026-05-31" })
      );
      expect(payroll.status, payroll.text).toBe(503);
      expect(payroll.body.message).toBe("The record changed concurrently. Reload and try again.");
    }));
});

describe("a partner container already offloaded", () => {
  it("cannot be edited", () =>
    withFactoryWorld(
      async (w) => {
        const container = await rowInserter(w.one)("sp_containers", {
          company_id: w.companyId,
          supplier_name: "Mill",
          invoice_number: "INV1",
          invoice_date: DAY,
          status: "offloaded",
        });
        const edit: AloneReply = [
          `patch /api/sp/containers/${container}`,
          { invoiceNumber: "INV2" },
          400,
          "Cannot edit an offloaded container",
        ];
        await repliesAlone(w, registerSpContainerUpdateRoutes, [edit]);
        const [stored] = await w.q("SELECT invoice_number FROM sp_containers WHERE id = $1", [container]);
        expect(stored.invoice_number).toBe("INV1");
      },
      { companyType: "supplier_partner" }
    ));
});

describe("a rent payment", () => {
  it("whose deletion the ledger refuses as a conflict stays, with the reason", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const own = { company_id: w.companyId, module: "PROPERTIES" };
      const unit = await insert("property_units", { ...own, unit_type: "Flat", location_group: "A", unit_number: "1" });
      const contract = await insert("property_contracts", { ...own, unit_id: unit, tenant_name: "T", start_date: DAY });
      const payment = await insert("property_payments", {
        ...own,
        contract_id: contract,
        unit_id: unit,
        amount: "5",
        payment_date: DAY,
        for_year: 2026,
        for_month: 5,
      });
      const res = await whileRefusing(w, /delete from "property_payments"/, { status: 409 }, () =>
        routeAlone(w, (app) => registerCentralRentalPaymentDeletionRoute(app, "PROPERTIES", "/api/properties")).delete(
          `/api/properties/payments/${payment}`
        )
      );
      expect(res.status, res.text).toBeGreaterThanOrEqual(400);
      expect(await w.q("SELECT id FROM property_payments WHERE id = $1", [payment])).toEqual([{ id: payment }]);
    }));
});
