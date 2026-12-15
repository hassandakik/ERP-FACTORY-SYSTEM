import { describe, it } from "vitest";
import { runHistoricalOtwRehearsal } from "./helpers/historicalOtwRehearsal";

// Receive, cancel and pre-receipt edit cases; lifecycle cases live in properties-historical-otw-postgres-lifecycle.test.ts.
describe("Historical OTW conversion disposable database rehearsal", () => {
  it.each([
    ["direct-git", "receive"],
    ["periodic-supplier", "receive"],
    ["periodic-freight", "receive"],
    ["direct-git", "cancel"],
    ["periodic-supplier", "cancel"],
    ["periodic-freight", "cancel"],
    ["direct-git", "adjust-receive"],
    ["periodic-supplier", "adjust-receive"],
    ["periodic-freight", "adjust-receive"],
    ["direct-git", "charge-receive"],
    ["periodic-supplier", "charge-receive"],
    ["periodic-freight", "charge-receive"],
  ] as const)(
    "preserves original canonical IDs, accounting basis and freight creditor (%s / %s)",
    async (mode, operation) => {
      await runHistoricalOtwRehearsal(mode, operation);
    },
    120000
  );
});
