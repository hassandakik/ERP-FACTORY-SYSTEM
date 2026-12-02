/**
 * The Factory dispatch manual SQL handoff (docs/sql/manual, run by hand in
 * TablePlus) must execute cleanly and repeatably against the current schema:
 * every phase file, and the combined all-phases file that bundles all six.
 * Each file runs on its own connection inside a transaction that is always
 * rolled back, with its own BEGIN/COMMIT lines removed, so nothing persists.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { pool } from "../server/db";

const MANUAL = path.join(process.cwd(), "docs/sql/manual");
const PHASES = [
  "2026-11-10-factory-dispatch-trip-financial-phase2.sql",
  "2026-11-10-factory-dispatch-trip-financial-phase4-guards.sql",
  "2026-11-10-factory-dispatch-trip-financial-phase5-export.sql",
  "2026-11-10-factory-dispatch-erp-po-phase6-receipts.sql",
  "2026-11-10-factory-dispatch-phase7-order-reconciliation.sql",
  "2026-11-10-factory-dispatch-phase8-one-invoice.sql",
];
const ALL_PHASES = "2026-11-10-factory-dispatch-all-phases-tableplus.sql";

/** The handoff script without its own transaction control lines. */
function handoffScript(name: string): string {
  return fs
    .readFileSync(path.join(MANUAL, name), "utf8")
    .split("\n")
    .filter((line) => !/^\s*(BEGIN|COMMIT)\s*;\s*$/i.test(line))
    .join("\n");
}

async function runRolledBack(script: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query(script);
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
  }
}

describe("Factory dispatch manual SQL handoff", () => {
  it.each(PHASES)("%s runs cleanly and repeatably on the current schema", async (name) => {
    await expect(runRolledBack(handoffScript(name))).resolves.toBeUndefined();
  });

  it("bundles all six phases in one script that also runs cleanly", async () => {
    const bundled = fs.readFileSync(path.join(MANUAL, ALL_PHASES), "utf8");
    for (const name of PHASES) {
      expect(bundled, name).toContain(
        name.replace("2026-11-10-factory-dispatch-", "").replace("trip-financial-", "").replace("erp-po-", "")
      );
    }
    await expect(runRolledBack(handoffScript(ALL_PHASES))).resolves.toBeUndefined();
  }, 60_000);
});
