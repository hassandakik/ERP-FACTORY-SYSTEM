/** Stock changed after midnight in Beirut belongs to the new day, although it is still yesterday in UTC. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applySilentProduction } from "../server/services/inventory/silentProductionService";
import { quickAdjustInventory } from "../server/services/inventory/inventoryQuickAdjustService";
import { erpWorld } from "./helpers/itemMarketFixture";
import type { FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { item } from "./helpers/voucherReadFixture";

const recordedDays = (w: FactoryWorld) =>
  w.q<{ source: string; day: string }>(
    `SELECT source_type AS source, movement_date::text AS day FROM inventory_value_movements
      WHERE company_id = $1 ORDER BY source_type`,
    [w.companyId]
  );

async function addStockTwice(w: FactoryWorld) {
  const stockItemId = await item(w, "Coat");
  await quickAdjustInventory(
    w.companyId,
    { stockItemId, locationId: w.locationId, quantity: 2, type: "add" },
    { userId: w.userId, username: w.username }
  );
  await applySilentProduction({
    companyId: w.companyId,
    locationId: w.locationId,
    type: "Production",
    items: [{ stockItemId, quantity: 1 }],
    actor: null,
  });
}

describe("the day of a stock movement", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T22:30:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is the Beirut day when the company has no time zone saved", async () => {
    await erpWorld(async (w) => {
      await addStockTwice(w);
      expect(await recordedDays(w)).toEqual([
        { source: "quick-adjust", day: "2026-12-11" },
        { source: "silent-production", day: "2026-12-11" },
      ]);
    });
  });

  it("follows the time zone saved for the company", async () => {
    await erpWorld(async (w) => {
      await w.q(
        `INSERT INTO company_settings (company_id, timezone) VALUES ($1, 'UTC')
           ON CONFLICT (company_id) DO UPDATE SET timezone = EXCLUDED.timezone`,
        [w.companyId]
      );
      await addStockTwice(w);
      expect(await recordedDays(w)).toEqual([
        { source: "quick-adjust", day: "2026-12-10" },
        { source: "silent-production", day: "2026-12-10" },
      ]);
    });
  });
});
