import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const harness = vi.hoisted(() => ({ where: vi.fn() }));

vi.mock("../server/db", () => ({
  db: {
    execute: async () => ({ rows: [{ present: true }] }),
    select: () => {
      const chain = {
        from: () => chain,
        innerJoin: () => chain,
        leftJoin: () => chain,
        where: async (condition: SQL) => {
          harness.where(condition);
          return [];
        },
      };
      return chain;
    },
  },
}));
vi.mock("../server/services/intercompany/linked-offload-read-model/linkedOffloadReadModel", () => ({
  hasLinkedOffloadReadSchema: async () => true,
}));

import { loadLinkedPostedAgentDuties } from "../server/services/intercompany/loadLinkedPostedAgentDuties";

describe("linked posted Agent/Duty query", () => {
  it("compiles a qualified container deletion predicate and retains company and voucher filters", async () => {
    await expect(loadLinkedPostedAgentDuties(1)).resolves.toEqual([]);
    expect(harness.where).toHaveBeenCalledTimes(1);
    const { sql } = new PgDialect().sqlToQuery(harness.where.mock.calls[0][0] as SQL);
    expect(sql).toContain('"containers"."deleted_at" IS NULL');
    expect(sql).not.toMatch(/\band\s+is null\b/i);
    expect(sql).toContain('"intercompany_destination_receipts"."destination_company_id" =');
    expect(sql).toContain('"vouchers"."optional" =');
    expect(sql).toContain('"vouchers"."reversal_of_voucher_id" is null');
  });
});
