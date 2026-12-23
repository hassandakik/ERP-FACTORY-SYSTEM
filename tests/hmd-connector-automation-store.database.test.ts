import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPhase12Automation } from "hmd-system-connector/automation";
import { createPostgresAutomationStore } from "hmd-system-connector/automation/postgres";
import { automationSchemaSql } from "hmd-system-connector/automation/postgres-schema";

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

it("keeps occurrence time across backoff, fences stale workers and terminates exhausted leases", async () => {
  const store = createPostgresAutomationStore(isolated, {
    table,
    leaseMs: 30000,
    randomToken: () => randomBytes(32).toString("hex"),
  });
  const now = Date.now();
  const plan = {
    jobId: "scheduled",
    employeeId: "owner",
    companyId: 7,
    operationId: "phase11.report.hmd_report_balances",
    mode: "prepare_sensitive" as const,
    maxAttempts: 3,
    schedule: { kind: "interval", expression: "PT1H", timeZone: "UTC" },
    planHash: "b".repeat(64),
    nextRunAt: new Date(now - 5000).toISOString(),
  };
  await store.register(plan);
  await store.register(plan);
  await expect(store.register({ ...plan, companyId: 8 })).rejects.toThrow("automation_plan_conflict");
  const [first] = await store.claimDue(now, 1);
  expect(first.planHash).toBe(plan.planHash);
  await store.fail(first.jobId, first.claimToken, "job_unavailable");
  expect(await store.claimDue(now + 20000, 1)).toHaveLength(0);
  const [retry] = await store.claimDue(now + 90000, 1);
  expect(retry.nextRunAt).toBe(first.nextRunAt);
  const [last] = await store.claimDue(now + 125000, 1);
  await expect(store.disable(retry.jobId, retry.claimToken)).rejects.toThrow();
  expect(last.nextRunAt).toBe(plan.nextRunAt);
  expect(await store.claimDue(now + 160000, 1)).toHaveLength(0);
  expect(await store.claimDue(now + 200000, 1)).toHaveLength(0);
});

import { startReportWorker } from "hmd-system-connector/automation/worker";
it("starts an isolated scheduled report from a real durable plan without granting execution", async () => {
  const store = createPostgresAutomationStore(isolated, { table, randomToken: () => randomBytes(32).toString("hex") });
  const calls: string[] = [];
  const worker = await startReportWorker({
    environment: "isolated",
    productionEnabled: false,
    store,
    clock: { now: Date.now },
    plans: [
      {
        jobId: "scheduled-owner",
        employeeId: "owner",
        companyId: 7,
        operationId: "phase11.report.hmd_report_history",
        mode: "prepare_sensitive",
        input: { limit: 5, offset: 0, filters: {}, format: "xlsx" },
        schedule: { kind: "interval", expression: "PT1H", timeZone: "UTC" },
        nextRunAt: new Date(Date.now() - 5000).toISOString(),
      },
    ],
    onError: () => {
      throw Error("Unexpected worker error");
    },
    connect: async (employeeId, companyId) => ({
      active: true,
      employeeId,
      companyId,
      callTool: async (t) => {
        calls.push(t.name);
        return {
          isError: false,
          structuredContent: { status: "approval_required", approvalId: "a".repeat(43), expiresAt: Date.now() + 90000 },
        };
      },
    }),
  });
  try {
    expect(await worker.tick()).toEqual([{ jobId: "scheduled-owner", status: "completed" }]);
    expect(await worker.tick()).toEqual([]);
    expect(calls).toEqual(["hmd_report_history_prepare"]);
  } finally {
    await worker.stop();
  }
});
