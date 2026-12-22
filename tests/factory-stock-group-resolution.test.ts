import { expect, it, vi } from "vitest";
import { db } from "../server/db";
import { resolveFactoryStockGroup } from "../server/services/factory/bales/resolveFactoryStockGroup";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

it("reuses a category by name without generating a second code", async () => {
  await withFactoryWorld(async ({ companyId, tag }) => {
    await db.transaction(async (tx) => {
      const code = vi.fn(() => tag);
      const group = await resolveFactoryStockGroup(tx, companyId, tag, code);
      expect(group).toBeGreaterThan(0);
      expect(await resolveFactoryStockGroup(tx, companyId, tag, code)).toBe(group);
      expect(code).toHaveBeenCalledTimes(1);
    });
  });
});

it("resolves a conflicting code only within the requesting company", async () => {
  await withFactoryWorld(async ({ companyId, tag, one }) => {
    const other = await one(
      "INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1, $2, 'factory', 'USD') RETURNING id",
      [tag + "B", tag + "B"]
    );
    await db.transaction(async (tx) => {
      const code = () => tag;
      const foreign = await resolveFactoryStockGroup(tx, other, tag, code);
      const local = await resolveFactoryStockGroup(tx, companyId, tag, code);
      expect(foreign).toBeGreaterThan(0);
      expect(local).toBeGreaterThan(0);
      expect(local).not.toBe(foreign);
      expect(await resolveFactoryStockGroup(tx, companyId, tag + " alias", code)).toBe(local);
    });
  });
});
