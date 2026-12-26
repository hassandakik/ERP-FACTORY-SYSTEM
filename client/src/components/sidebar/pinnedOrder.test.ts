import { describe, expect, it } from "vitest";
import { reconcilePinnedOrder } from "./pinnedOrder";

const defaults = [
  "/properties/daybook",
  "/properties/agents",
  "/properties/rentals",
  "/properties/accounts",
  "/properties/vouchers",
  "/properties/analytics",
];

describe("reconcilePinnedOrder", () => {
  it("keeps the user's old ordering and appends newly promoted pages", () => {
    expect(reconcilePinnedOrder(["/properties/agents", "/properties/daybook"], defaults)).toEqual([
      "/properties/agents",
      "/properties/daybook",
      "/properties/rentals",
      "/properties/accounts",
      "/properties/vouchers",
      "/properties/analytics",
    ]);
  });

  it("preserves an arbitrary saved arrangement of all six pages", () => {
    const chosen = [
      "/properties/analytics",
      "/properties/vouchers",
      "/properties/rentals",
      "/properties/daybook",
      "/properties/accounts",
      "/properties/agents",
    ];
    expect(reconcilePinnedOrder(chosen, defaults)).toEqual(chosen);
  });

  it("removes retired, duplicate, and invalid entries", () => {
    expect(reconcilePinnedOrder(["/retired", "/properties/agents", 44, "/properties/agents"], defaults)).toEqual([
      "/properties/agents",
      "/properties/daybook",
      "/properties/rentals",
      "/properties/accounts",
      "/properties/vouchers",
      "/properties/analytics",
    ]);
  });

  it("inserts newly pinned Global Ledger directly after Agent Ledger without disturbing other saved links", () => {
    for (const prefix of ["", "/properties"]) {
      const agents = prefix + "/agents";
      const global = prefix + "/global-ledger";
      const daybook = prefix + "/daybook";
      const vouchers = prefix + "/vouchers";
      const urls = [agents, global, daybook, vouchers];
      expect(reconcilePinnedOrder([vouchers, agents, daybook], urls)).toEqual([vouchers, agents, global, daybook]);
      expect(reconcilePinnedOrder([global, daybook, agents, vouchers], urls)).toEqual([
        global,
        daybook,
        agents,
        vouchers,
      ]);
      expect(reconcilePinnedOrder(null, urls)).toEqual(urls);
    }
  });

  it("uses default order for malformed stored values", () => {
    expect(reconcilePinnedOrder({ routes: defaults }, defaults)).toEqual(defaults);
    expect(reconcilePinnedOrder(null, defaults)).toEqual(defaults);
  });
});
