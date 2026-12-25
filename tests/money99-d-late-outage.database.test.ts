/** A database that stops answering part-way: the request is answered as an error and nothing is stored. */
import { describe, it } from "vitest";

import { stockRows } from "./helpers/money99bStock";
import { expectFailures } from "./helpers/money99dOutage";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

describe("while the database does not answer", () => {
  it("factory lists and forms report the failure", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      await insert("factory_workers", { company_id: w.companyId, full_name: "Presser" });
      await expectFailures(w, [
        { request: "get /api/factory/bale-ledger", statement: /factory_bales/ },
        { request: "get /api/factory/bale-ledger/details?section=sold", statement: /factory_bales/ },
        { request: "get /api/factory/containers/1", statement: /factory_containers/ },
        { request: "get /api/factory/raw-stock/recalc/historical-replay", statement: /factory_suppliers/ },
        {
          request: "post /api/factory/scheduled-containers",
          body: { date: DAY, shippingCompany: "Line", scheduledContainers: 1 },
          statement: /insert into "factory_scheduled_containers"/,
        },
        {
          request: "post /api/factory/shipping-availability",
          body: { date: DAY, shippingCompany: "Line", availableContainers: 1 },
          statement: /insert into "factory_shipping_availability"/,
        },
        {
          request: "post /api/factory/payroll/generate",
          body: { startDate: DAY, endDate: DAY },
          statement: /factory_workers/,
        },
      ]);
    }));

  it("ERP lists, reports and imports report the failure", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const kept = await s.item("Kept");
      const twin = await s.item("Twin");
      const account = await s.account("Till", "Cash");
      const container = await s.container();
      await expectFailures(w, [
        { request: `get /api/ledger-accounts/${account}`, statement: /from "ledger_accounts"/ },
        { request: `get /api/stock-items/${kept}/merge-preview?duplicateId=${twin}`, statement: /inventory/ },
        {
          request: "put /api/accounts/display-layout",
          body: { nodes: [{ key: "group:abcdefgh", type: "group", name: "A", parentKey: null, order: 0 }] },
          statement: /INSERT INTO account_display_layout/,
        },
        {
          request: `post /api/locations/${w.locationId}/import-cost-prices`,
          body: { updates: [{ barcode: "B1", costPrice: "5" }] },
          statement: /gl_inventory_cutovers/,
        },
        {
          request: `post /api/containers/${container}/offload`,
          body: { locationId: w.locationId, offloadDate: DAY, charges: [], items: [] },
          statement: /containers/,
        },
      ]);
    }));
});
