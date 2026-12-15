import { describe, it } from "vitest";
import { runHistoricalOtwRehearsal } from "./helpers/historicalOtwRehearsal";

// Payment, identity, local-charge, stock-hold and reversal cases; see also properties-historical-otw-postgres.test.ts.
describe("Historical OTW conversion disposable database rehearsal", () => {
  it.each([
    ["periodic-supplier", "payment-reverse"],
    ["periodic-supplier", "identity-receive"],
    ["direct-git", "local-receive"],
    ["periodic-supplier", "local-receive"],
    ["periodic-freight", "local-receive"],
    ["periodic-supplier", "shortage-plan"],
    ["periodic-supplier", "old-hold-stock"],
    ["periodic-supplier", "reverse-receive"],
  ] as const)(
    "preserves original canonical IDs, accounting basis and freight creditor (%s / %s)",
    async (mode, operation) => {
      await runHistoricalOtwRehearsal(mode, operation);
    },
    120000
  );
});
