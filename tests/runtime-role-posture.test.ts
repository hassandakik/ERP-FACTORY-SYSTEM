/**
 * The startup gate's report of the database role the application runs as:
 * the owner/superuser is flagged (row security on non-FORCE'd tables does not
 * bind it), erp_app is restricted, and DATABASE_REQUIRE_RESTRICTED_ROLE turns
 * the warning into a refusal.
 */
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveDatabaseSsl } from "../server/lib/databaseSsl.mjs";
import { evaluateRuntimeRolePosture, readRuntimeRolePosture } from "../server/schema/runtimeRolePosture.mjs";

const databaseUrl = process.env.DATABASE_URL;
const describeDatabase = databaseUrl ? describe : describe.skip;

describeDatabase("runtime database role posture", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl, ssl: resolveDatabaseSsl(databaseUrl) });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
  });

  it("flags the owner connection and refuses it only when a restricted role is required", async () => {
    const posture = await readRuntimeRolePosture(client);
    expect(posture.restricted).toBe(false);
    expect(evaluateRuntimeRolePosture(posture, {}).level).toBe("WARN");
    expect(evaluateRuntimeRolePosture(posture, { DATABASE_REQUIRE_RESTRICTED_ROLE: "1" }).level).toBe("ERROR");
  });

  it("accepts erp_app as restricted", async () => {
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE erp_app");
      const posture = await readRuntimeRolePosture(client);
      expect(posture).toEqual({
        role: "erp_app",
        superuser: false,
        bypassRls: false,
        ownedTables: 0,
        restricted: true,
      });
      expect(evaluateRuntimeRolePosture(posture, { DATABASE_REQUIRE_RESTRICTED_ROLE: "1" }).level).toBe("INFO");
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
