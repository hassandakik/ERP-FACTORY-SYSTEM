import assert from "node:assert/strict";
import { test } from "node:test";
import { rankSharedEngineCandidates } from "../scripts/lib/architecture-ranking.mjs";

const item = (file, line = 12) => ({ file, name: "compute", line });
test("shared engine candidates prioritize financial rules and avoid counting identical groups twice", () => {
  const accounting = [item("server/services/accounting/valuation.ts"), item("server/routes/stats/stock.ts")];
  const generic = [item("client/src/lib/download.ts"), item("client/src/hooks/useDownload.ts")];
  const intraFile = [item("server/services/ledger.ts", 5), item("server/services/ledger.ts", 27)];
  const result = rankSharedEngineCandidates({
    exact: [generic, accounting, intraFile],
    identifierNormalized: [[...accounting].reverse()],
  });
  assert.equal(result.length, 2);
  assert.equal(result[0].kind, "exact");
  assert.equal(result[0].priority, 2);
  assert.equal(result[0].crossDomain, true);
  assert.deepEqual(result[0].risks, ["financial-or-inventory-review"]);
  assert.equal(result[1].priority, 0);
});

test("normalized-only clones remain review leads with their source locations", () => {
  const result = rankSharedEngineCandidates({
    exact: [],
    identifierNormalized: [[item("server/services/security/auth.ts"), item("server/middleware/permissions.ts")]],
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, "identifier-normalized");
  assert.equal(result[0].priority, 1);
  assert.equal(result[0].locations.length, 2);
});
