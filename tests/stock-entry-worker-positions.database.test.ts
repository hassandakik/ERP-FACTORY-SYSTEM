/**
 * Which worker and production position a Stock Entry bale is credited to: one
 * position on the day is chosen for the operator, several must be chosen
 * between, and a worker or position that does not fit the day is refused.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import {
  resolveStockEntryProductionAttributions,
  type StockEntryProductionAttributionInput,
} from "../server/services/factory/stockEntryProductionAttribution";
import { rowInserter } from "./helpers/insertRow";
import { MISSING_ID } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-03-10";
const nobody = { workerId: null, workerName: null, productionPositionId: null, productionPositionName: null };

async function crew(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const worker = (full_name: string, active = true) => insert("factory_workers", { company_id, full_name, active });
  const position = (name: string) => insert("factory_production_positions", { company_id, name });
  const join = (worker_id: number, position_id: number, effective_from: string, effective_to: string | null = null) =>
    insert("factory_production_position_memberships", {
      company_id,
      worker_id,
      position_id,
      effective_from,
      effective_to,
    });
  const [ana, ben, cy, gone] = [
    await worker("Ana"),
    await worker("Ben"),
    await worker("Cy"),
    await worker("Gone", false),
  ];
  const [press, sort] = [await position("Pressing"), await position("Sorting")];
  await join(ana, press, "2026-01-01");
  // Ana sorted until the day itself, which is no longer hers.
  await join(ana, sort, "2026-01-01", DAY);
  await join(ben, press, "2026-01-01");
  await join(ben, sort, "2026-03-01");
  const read = (...items: StockEntryProductionAttributionInput[]) =>
    db.transaction((tx) => resolveStockEntryProductionAttributions(tx, w.companyId, DAY, items));
  return { ana, ben, cy, gone, press, sort, read };
}

describe("the worker and position of a stock entry bale", () => {
  it("credits the one position of the day, the chosen one of several, or only the worker", async () => {
    await withFactoryWorld(async (w) => {
      const { ana, ben, cy, press, sort, read } = await crew(w);
      expect(await read({}, { finalizedBy: "", productionPositionId: "" })).toEqual([nobody, nobody]);
      expect(
        await read(
          { finalizedBy: String(ana), productionPositionId: "" },
          { finalizedBy: ben, productionPositionId: String(sort) },
          { finalizedBy: cy },
          { finalizedBy: null }
        )
      ).toEqual([
        { workerId: ana, workerName: "Ana", productionPositionId: press, productionPositionName: "Pressing" },
        { workerId: ben, workerName: "Ben", productionPositionId: sort, productionPositionName: "Sorting" },
        { workerId: cy, workerName: "Cy", productionPositionId: null, productionPositionName: null },
        nobody,
      ]);
    });
  });

  it("refuses a worker or a position that does not fit", async () => {
    await withFactoryWorld(async (w) => {
      const { ana, ben, gone, press, sort, read } = await crew(w);
      const alone = "A production position cannot be assigned without a worker";
      await expect(read({ productionPositionId: press })).rejects.toThrow(alone);
      await expect(read({ finalizedBy: ana }, { finalizedBy: "", productionPositionId: press })).rejects.toThrow(alone);
      for (const finalizedBy of [gone, MISSING_ID])
        await expect(read({ finalizedBy })).rejects.toThrow(
          "One or more selected workers are inactive or belong to another company"
        );
      for (const finalizedBy of ["somebody", -4])
        await expect(read({ finalizedBy: ana }, { finalizedBy })).rejects.toThrow("Invalid worker selection");
      for (const productionPositionId of ["first", 0])
        await expect(read({ finalizedBy: ana, productionPositionId })).rejects.toThrow(
          "Invalid production position selected for Ana"
        );
      await expect(read({ finalizedBy: ana, productionPositionId: sort })).rejects.toThrow(
        "Ana is not assigned to the selected production position on 2026-03-10"
      );
      await expect(read({ finalizedBy: ben })).rejects.toThrow(
        "Ben belongs to multiple production positions on 2026-03-10. Select a Production Position before saving Stock Entry."
      );
    });
  });
});
