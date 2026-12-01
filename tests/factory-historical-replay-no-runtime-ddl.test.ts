import { describe, expect, it } from "vitest";

import { hasTable } from "./helpers/schemaManifest";

// Runtime route code issuing DDL is caught repository-wide by `npm run audit:runtime-ddl`
// (server/ and shared/), so this suite only checks the tables are owned by migrations.
describe("Historical Replay schema ownership", () => {
  it("keeps consumed-token and undo tables in the schema migrations", () => {
    expect(hasTable("factory_replay_consumed_tokens")).toBe(true);
    expect(hasTable("factory_recalc_undo_log")).toBe(true);
  });
});
