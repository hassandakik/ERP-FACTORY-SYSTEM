/** A late container charge owed to a supplier counts on every supplier page while it stands, and on none once undone. */
import { describe, expect, it } from "vitest";
import { buildBrokerStatement } from "../server/services/factory/suppliers/broker/_helpers";
import { loadSupplierSettlementBalances } from "../server/services/factory/suppliers/balance/settlementPools";
import type { FactoryNetPositionAsOf } from "../shared/factoryNetPositionAsOf";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { factoryRate, ok } from "./helpers/routeReplies";

async function world(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const broker = await insert("factory_suppliers", { company_id, name: "Broker", is_broker: true });
  const haulier = await insert("factory_suppliers", {
    company_id,
    name: "Haulier",
    parent_id: broker,
    current_raw_material_cost_per_kg_usd: 2,
  });
  const container = await insert("factory_containers", {
    company_id,
    container_number: "LATE1",
    supplier_id: haulier,
    status: "OFFLOADED",
    total_kg: 1000,
    actual_received_kg: 1000,
    rate_per_kg: 2,
    rate_per_kg_usd: 2,
    final_payable_amount: "2000",
  });
  await insert("factory_raw_stock", {
    company_id,
    container_id: container,
    received_kg: 1000,
    used_kg: 0,
    cost_per_kg: 2,
    cost_per_kg_usd: 2,
    offloaded_at: "2026-04-10",
  });
  return { broker, haulier, charges: `/api/factory/containers/${container}/post-offload-charges` };
}

const PAGES = (broker: number, haulier: number) => [
  `suppliers/${haulier}/balance`,
  `suppliers/${haulier}/statement`,
  `suppliers/${broker}/broker-statement`,
  `suppliers/${broker}/broker-visual-statement`,
  "suppliers/with-balances",
  "suppliers/fx-diagnostic",
  "net-position",
];

describe("An undone late charge", () => {
  it.each(["USD", "EUR"])("leaves every supplier page as it was before a %s charge", (currencyCode) =>
    withFactoryWorld(async (w) => {
      await factoryRate(w, "EUR", "1.5");
      const { broker, haulier, charges } = await world(w);
      const read = async () => {
        const pages: Record<string, unknown> = {};
        for (const page of PAGES(broker, haulier)) {
          const body = await ok(w, "get", `/api/factory/${page}`);
          pages[page] = JSON.parse(JSON.stringify(body, (key, value) => (key === "scannedAt" ? 0 : value)));
        }
        return pages;
      };
      const before = await read();
      await ok(w, "post", charges, {
        txDate: "2026-05-05",
        charges: [{ amount: "50", currencyCode, description: "Truck", supplierId: haulier }],
      });
      const during = await read();
      const changed = Object.keys(before).filter((p) => JSON.stringify(before[p]) !== JSON.stringify(during[p]));
      expect(changed).toEqual(expect.arrayContaining(PAGES(broker, haulier).slice(0, 5)));
      const [charge] = await ok(w, "get", charges);
      await ok(w, "delete", `${charges}/${charge.id}`, { undoDate: "2026-05-07" });
      expect(await read()).toEqual(before);
    })
  );

  it("still counts in a past report dated before it was undone", () =>
    withFactoryWorld(async (w) => {
      const { broker, haulier, charges } = await world(w);
      await ok(w, "post", charges, {
        txDate: "2026-05-05",
        charges: [{ amount: "50", description: "Truck", supplierId: haulier }],
      });
      const [charge] = await ok(w, "get", charges);
      await ok(w, "delete", `${charges}/${charge.id}`, { undoDate: "2026-05-07" });
      await w.q(
        "UPDATE factory_offload_additional_charges SET created_at = '2026-05-05', deleted_at = '2026-05-07' WHERE id = $1",
        [charge.id]
      );
      await w.q("UPDATE factory_suppliers SET created_at = '2026-05-01' WHERE company_id = $1", [w.companyId]);
      await w.q("UPDATE factory_containers SET created_at = '2026-05-01' WHERE company_id = $1", [w.companyId]);
      const owed = async (asOf: string) => {
        const knownAt: FactoryNetPositionAsOf = {
          asOf,
          businessToday: "2026-06-01",
          timeZone: "UTC",
          isHistorical: true,
          historyBasis: "known-at-cutoff",
        };
        const balances = await loadSupplierSettlementBalances(w.companyId, {
          includeOtw: true,
          asOf,
          knownAt,
          configuredFxRates: {},
        });
        const statement = await buildBrokerStatement(broker, w.companyId, true, { asOf, knownAt });
        return [
          Number(balances.get(haulier)?.settlementBalances[0]?.balance),
          JSON.stringify(statement).includes("Truck"),
        ];
      };
      expect([await owed("2026-05-04"), await owed("2026-05-06"), await owed("2026-05-07")]).toEqual([
        [2000, false],
        [2050, true],
        [2000, false],
      ]);
    }));
});
