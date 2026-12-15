import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPhase12Automation } from "../../hmd-system-connector/src/automation/index.mjs";
import { createPostgresAutomationStore } from "../../hmd-system-connector/src/automation/postgres-store.mjs";
import { automationSchemaSql } from "../../hmd-system-connector/src/automation/postgres-schema.mjs";

const tag = randomBytes(6).toString("hex");
const table = `hmd_connector_automation_${tag}`;
const index = `hmd_connector_automation_due_${tag}`;
let isolated: Pool;

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD automation tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 4 });
  await isolated.query(
    automationSchemaSql
      .replaceAll("hmd_connector_automation_jobs", table)
      .replaceAll("hmd_connector_automation_due_idx", index)
  );
});

afterAll(async () => {
  if (isolated) {
    await isolated.query(`DROP TABLE IF EXISTS "${table}"`);
    await isolated.end();
  }
});

describe("HMD durable automation store on PostgreSQL", () => {
  it("claims once, completes with fencing, advances interval and disables immediately after revocation", async () => {
    const due = new Date(Date.now() - 60_000);
    await isolated.query(
      `INSERT INTO "${table}" (job_id,company_id,owner_employee_id,operation_id,mode,schedule,next_run_at)
       VALUES ('job-1',7,'employee-1','phase11.report.hmd_report_stock_items','read',$1::jsonb,$2)`,
      [JSON.stringify({ kind: "interval", expression: "PT1H", timeZone: "UTC" }), due]
    );
    let sequence = 0;
    const store = createPostgresAutomationStore(isolated, {
      table,
      randomToken: () => `${String(++sequence).padStart(2, "0")}${"t".repeat(41)}`,
    });
    const [first, second] = await Promise.all([store.claimDue(Date.now(), 10), store.claimDue(Date.now(), 10)]);
    expect(first.length + second.length).toBe(1);
    const claim = [...first, ...second][0] as { claimToken: string };
    await store.complete("job-1", claim.claimToken, { rows: 1 });
    await expect(store.complete("job-1", claim.claimToken, { rows: 1 })).rejects.toThrow("automation_claim_lost");
    const completed = await isolated.query(
      `SELECT state,attempt_count,last_result,next_run_at>$1 AS advanced FROM "${table}" WHERE job_id='job-1'`,
      [due]
    );
    expect(completed.rows).toEqual([
      { state: "scheduled", attempt_count: 0, last_result: { rows: 1 }, advanced: true },
    ]);

    await isolated.query(
      `INSERT INTO "${table}" (job_id,company_id,owner_employee_id,operation_id,mode,schedule,next_run_at)
       VALUES ('job-cron',7,'employee-1','phase11.report.hmd_report_stock_items','read',$1::jsonb,'2026-03-08T06:59:00Z')`,
      [JSON.stringify({ kind: "cron", expression: "30 2 * * *", timeZone: "America/New_York" })]
    );
    const cronClaims = await store.claimDue(Date.parse("2026-03-08T07:00:00Z"), 10);
    const cronClaim = cronClaims.find((job: { jobId: string }) => job.jobId === "job-cron") as { claimToken: string };
    await store.complete("job-cron", cronClaim.claimToken, { rows: 1 });
    const cronNext = await isolated.query(
      `SELECT to_char(next_run_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS next FROM "${table}" WHERE job_id='job-cron'`
    );
    expect(cronNext.rows).toEqual([{ next: "2026-03-09T06:30:00Z" }]);
    await isolated.query(`UPDATE "${table}" SET enabled=false,state='disabled' WHERE job_id='job-cron'`);

    await isolated.query(`UPDATE "${table}" SET next_run_at=now()-interval '1 minute' WHERE job_id='job-1'`);
    const runner = createPhase12Automation({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: "b22b2d1ce2e434656546a8f80a3966c745b8d647",
      store,
      authorize: async () => ({ active: false }),
      executeRead: async () => {
        throw new Error("must not execute");
      },
      prepareSensitive: async () => {
        throw new Error("must not prepare");
      },
      sendAlert: async () => {
        throw new Error("must not send");
      },
      clock: { now: () => Date.now() },
    });
    expect(await runner.runDue()).toEqual([{ jobId: "job-1", status: "failed" }]);
    const revoked = await isolated.query(`SELECT enabled,state FROM "${table}" WHERE job_id='job-1'`);
    expect(revoked.rows).toEqual([{ enabled: false, state: "disabled" }]);
  });
});
