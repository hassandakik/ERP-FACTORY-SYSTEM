import { describe, expect, it } from "vitest";
import { productionOtwDatabase, productionOtwTarget } from "../server/services/intercompany/historical-receipt/propertiesProductionCutoverApproval";

const env = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://synthetic:synthetic@erp.invalid/erp_live",
  RENDER_GIT_COMMIT: "9".repeat(40),
};
const identity = { db: "erp_live", cluster: "123456", primary: true, rlsRole: true };

describe("Direct production OTW database authority", () => {
  it("does not require the old activation flag, manifest, signature, key, or backup", () => {
    expect(productionOtwDatabase(identity, env)).toEqual({
      database: "erp_live", systemIdentifier: "123456", releaseCommit: env.RENDER_GIT_COMMIT,
    });
    expect(productionOtwDatabase(identity, {
      ...env, PROPERTIES_PRODUCTION_OTW_ENABLE: "", PROPERTIES_PRODUCTION_OTW_APPROVAL: "",
      PROPERTIES_PRODUCTION_OTW_SIGNATURE: "", PROPERTIES_PRODUCTION_OTW_VERIFY_KEY: "",
    })).not.toBeNull();
  });
  it("rejects test, local, restored and unconfigured databases", () => {
    for (const config of [
      {}, { ...env, NODE_ENV: "test" },
      { ...env, PROPERTIES_TEST_CUTOVER_ENABLE: "COMMIT_ISOLATED_TEST_ONLY" },
      { ...env, DATABASE_URL: "postgres://x@localhost/erp_live" },
      { ...env, DATABASE_URL: "postgres://x@erp.invalid/erp_demo" },
      { ...env, DATABASE_URL: "postgres://x@erp.invalid/erp_copy" },
      { ...env, DATABASE_URL: "https://erp.invalid/erp_live" },
    ]) expect(productionOtwTarget(config)).toBeNull();
  });
  it("checks the actual database, cluster identifier, primary and RLS role", () => {
    for (const actual of [
      undefined, { ...identity, db: "wrong" }, { ...identity, cluster: "" },
      { ...identity, primary: false }, { ...identity, rlsRole: false },
    ]) expect(productionOtwDatabase(actual, env)).toBeNull();
  });
});
