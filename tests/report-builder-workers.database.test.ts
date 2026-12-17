/**
 * Phase 25: Report Builder workers competing on a real PostgreSQL database.
 *
 * Unlike the rolled-back suites, competing workers need separate connections,
 * so fixtures here are committed under a unique synthetic company per test
 * (the same approach as seedTestData). The full chain runs through the real
 * services: occurrence enqueue -> run claim -> generation -> delivery queue ->
 * delivery claim -> finish / lease expiry. The grant is a test grant that
 * allows schedule execution and delivery; the production grant still denies
 * both (see the Phase 25 certification record). No message is ever sent: the
 * "provider outcome" is handed to finishReportDelivery directly.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import {
  assertScheduledClaim,
  claimScheduledRun,
  enqueueScheduleOccurrence,
  listClaimableScheduledRuns,
  listDueReportSchedules,
  scheduledCommand,
} from "../server/services/reportBuilder/automation-grant/scheduledRunQueue";
import { generateClaimedReport } from "../server/services/reportBuilder/report-generation/reportGeneration";
import { downloadGeneratedReport } from "../server/services/reportBuilder/report-run-read/reportRunRead";
import { queueScheduledReportDelivery } from "../server/services/reportBuilder/delivery-queue/deliveryQueue";
import {
  claimReportDelivery,
  expireReportDelivery,
  finishReportDelivery,
  listDueReportDeliveries,
  retryFailedReportDelivery,
} from "../server/services/reportBuilder/delivery-attempts/deliveryAttempts";
import {
  createPrivateReportStore,
  type PrivateArchiveStore,
} from "../server/services/reportBuilder/automation-grant/privateReportStore";
import { sweepExpiredReportArtifacts } from "../server/services/reportBuilder/automation-runtime/archiveRetention";
import type { ReportApiGrant } from "../server/services/reportBuilder/report-grant/reportGrant";
import { db } from "../server/db";
import { blankTemplateDefinition, templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import { defined } from "@shared/defined";

let storageRoot = "";
let store: PrivateArchiveStore;
let seq = 0;

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("Report Builder worker tests require an isolated localhost test database");
  }
  storageRoot = await mkdtemp(join(tmpdir(), "report-builder-workers-"));
  await chmod(storageRoot, 0o700);
  await writeFile(join(storageRoot, ".report-builder-volume"), "report-builder-private-v1\n", { mode: 0o600 });
  store = await createPrivateReportStore({ root: storageRoot, encryptionKey: randomBytes(32) });
});
afterAll(async () => {
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
});

const definition = templateDefinitionSchema.parse({
  ...blankTemplateDefinition(),
  worksheets: [
    {
      key: "sheet",
      name: "Summary",
      sections: [{ kind: "label", key: "title", anchor: { row: 1, column: 1 }, text: "Synthetic scheduled report" }],
    },
  ],
});

/** Test-only grant: schedule execution and delivery allowed for the one synthetic principal. */
function testGrant(actorId: string, companyId: number): ReportApiGrant {
  const own = async (id: number) => id === companyId;
  return {
    actorId,
    canManage: async (_action, id) => own(id),
    canUseArtifact: async (id) => own(id),
    canBindSource: async () => false,
    canRead: async () => false,
    canBrowseCompany: async () => false,
    canBrowseKind: async () => false,
    canReadAccount: async () => false,
    canManageGroup: async () => false,
    canWriteManualInput: async () => false,
    canGenerate: async (id) => own(id),
    canReadRun: async (id) => own(id),
    canDownloadRun: async (id) => own(id),
    canManageSchedule: async (_action, id) => own(id),
    canExecuteSchedule: async (id) => own(id),
    canManageRecipient: async (_action, id) => own(id),
    canConfigureRecipients: async (id) => own(id),
    canDeliverReport: async (input) => own(input.companyId),
    canRetryDelivery: async (id) => own(id),
    validateForPublish: async () => ({ ok: false }),
    validateGenerated: async ({ command }) => ({ ok: command.mode === "scheduled", issues: [] }),
  } as ReportApiGrant;
}

interface World {
  companyId: number;
  actorId: string;
  grant: ReportApiGrant;
  templateId: string;
  versionId: string;
  scheduleId: string;
  recipientId: string;
  scope: <T>(work: () => Promise<T>) => Promise<T>;
}

/** Commits a synthetic company with a published static template, a due daily schedule and one recipient. */
async function seedWorld(): Promise<World> {
  const tag = `RBW${process.pid}${Date.now().toString(36)}${++seq}`.toUpperCase().slice(0, 18);
  const company = await pool.query<{ id: number }>(
    "INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id",
    [tag]
  );
  const companyId = Number(company.rows[0].id);
  const actorId = `synthetic-${tag.toLowerCase()}`;
  const templateId = randomUUID();
  const versionId = randomUUID();
  const scheduleId = randomUUID();
  const recipientId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(companyId)]);
    await client.query(
      "INSERT INTO report_templates (company_id, id, name, created_by, retention_days) VALUES ($1, $2, 'Synthetic worker template', $3, 30)",
      [companyId, templateId, actorId]
    );
    await client.query(
      "INSERT INTO report_template_versions (company_id, id, template_id, version_no, state, definition, created_by, published_at) VALUES ($1, $2, $3, 1, 'published', $4, $5, now())",
      [companyId, versionId, templateId, JSON.stringify(definition), actorId]
    );
    // Due yesterday at 09:00 UTC, well inside the 36 hour catch-up window.
    await client.query(
      `INSERT INTO report_schedules (company_id, id, template_id, version_id, name, timezone, recurrence, enabled, next_run_at, principal_user_id, created_by)
       VALUES ($1, $2, $3, $4, 'Synthetic daily', 'UTC', $5, true, date_trunc('day', now()) - interval '15 hours', $6, $6)`,
      [companyId, scheduleId, templateId, versionId, JSON.stringify({ frequency: "daily", time: "09:00" }), actorId]
    );
    await client.query(
      "INSERT INTO report_recipients (company_id, id, name, chat_id, kind, enabled, created_by) VALUES ($1, $2, 'Synthetic recipient', $3, 'individual', true, $4)",
      [companyId, recipientId, `9610000${String(seq).padStart(5, "0")}@c.us`, actorId]
    );
    await client.query(
      "INSERT INTO report_schedule_recipients (company_id, schedule_id, recipient_id) VALUES ($1, $2, $3)",
      [companyId, scheduleId, recipientId]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  const grant = testGrant(actorId, companyId);
  const scope = <T>(work: () => Promise<T>) =>
    runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), work);
  return { companyId, actorId, grant, templateId, versionId, scheduleId, recipientId, scope };
}

async function runRows(companyId: number) {
  const { rows } = await pool.query(
    "SELECT id, state, claim_token FROM report_runs WHERE company_id = $1 ORDER BY created_at",
    [companyId]
  );
  return rows;
}

/** Enqueues, claims and generates the due occurrence; returns the validated run id. */
async function validatedScheduledRun(world: World) {
  const now = new Date();
  const [due] = await world.scope(() => listDueReportSchedules(world.grant, now));
  const runId = defined(await world.scope(() => enqueueScheduleOccurrence(due, world.grant, now)), "runId");
  expect(runId).toBeTruthy();
  const [candidate] = await world.scope(() => listClaimableScheduledRuns(world.grant, now));
  const claim = await world.scope(() => claimScheduledRun(candidate, world.grant, now));
  expect(claim).not.toBeNull();
  const result = await world.scope(() =>
    generateClaimedReport(
      scheduledCommand({ ...due, versionId: world.versionId }, new Date(defined(claim, "claim").scheduledFor)),
      defined(claim, "claim"),
      world.grant,
      store
    )
  );
  expect(result.state).toBe("validated");
  return { runId: runId, artifactSha256: defined(result.artifactSha256, "result.artifactSha256") };
}

describe("Report Builder workers on real PostgreSQL", () => {
  it("generates and downloads the real XLSX once, then fails closed after download revocation", async () => {
    const world = await seedWorld();
    const { runId, artifactSha256 } = await validatedScheduledRun(world);

    const downloaded = await world.scope(() => downloadGeneratedReport({ runId }, world.grant, store));
    expect(downloaded.contentType).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(downloaded.filename).toMatch(/^report-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(downloaded.cacheControl).toBe("private, no-store");
    expect(downloaded.bytes.subarray(0, 4).toString("hex")).toBe("504b0304");
    expect(createHash("sha256").update(downloaded.bytes).digest("hex")).toBe(artifactSha256);

    // A second read is the same immutable artifact, not duplicate generation.
    const repeated = await world.scope(() => downloadGeneratedReport({ runId }, world.grant, store));
    expect(repeated.sha256).toBe(artifactSha256);
    expect(await runRows(world.companyId)).toHaveLength(1);
    const { rows: artifacts } = await pool.query(
      "SELECT id, sha256 FROM report_artifacts WHERE company_id = $1 AND kind = 'generated'",
      [world.companyId]
    );
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0].sha256).toBe(artifactSha256);

    const revoked = { ...world.grant, canDownloadRun: async () => false } as ReportApiGrant;
    await expect(world.scope(() => downloadGeneratedReport({ runId }, revoked, store))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("creates exactly one run when two workers enqueue the same due occurrence", async () => {
    const world = await seedWorld();
    const now = new Date();
    const [due] = await world.scope(() => listDueReportSchedules(world.grant, now));
    expect(due?.id).toBe(world.scheduleId);
    const results = await Promise.allSettled([
      world.scope(() => enqueueScheduleOccurrence(due, world.grant, now)),
      world.scope(() => enqueueScheduleOccurrence(due, world.grant, now)),
    ]);
    const created = results.filter((r) => r.status === "fulfilled" && r.value).length;
    expect(created).toBe(1);
    expect(await runRows(world.companyId)).toHaveLength(1);
    // The schedule advanced past the claimed occurrence; replaying the stale candidate creates nothing.
    const { rows } = await pool.query("SELECT next_run_at FROM report_schedules WHERE company_id = $1", [
      world.companyId,
    ]);
    expect(new Date(rows[0].next_run_at).getTime()).toBeGreaterThan(defined(due.nextRunAt, "due.nextRunAt").getTime());
    expect(await world.scope(() => enqueueScheduleOccurrence(due, world.grant, now))).toBeNull();
    expect(await runRows(world.companyId)).toHaveLength(1);
  });

  it("gives the run to exactly one of two competing claimers and fences the loser", async () => {
    const world = await seedWorld();
    const now = new Date();
    const [due] = await world.scope(() => listDueReportSchedules(world.grant, now));
    await world.scope(() => enqueueScheduleOccurrence(due, world.grant, now));
    const [candidate] = await world.scope(() => listClaimableScheduledRuns(world.grant, now));
    const claims = await Promise.all([
      world.scope(() => claimScheduledRun(candidate, world.grant, now)),
      world.scope(() => claimScheduledRun(candidate, world.grant, now)),
    ]);
    const winners = claims.filter(Boolean);
    expect(winners).toHaveLength(1);
    const [run] = await runRows(world.companyId);
    expect(run.state).toBe("running");
    expect(run.claim_token).toBe(defined(winners[0], "winners[0]").token);
  });

  it("rejects a stale claim token after its lease expires and another worker reclaims the run", async () => {
    const world = await seedWorld();
    const now = new Date();
    const [due] = await world.scope(() => listDueReportSchedules(world.grant, now));
    await world.scope(() => enqueueScheduleOccurrence(due, world.grant, now));
    const [candidate] = await world.scope(() => listClaimableScheduledRuns(world.grant, now));
    const first = defined(await world.scope(() => claimScheduledRun(candidate, world.grant, now)), "first");
    expect(first).not.toBeNull();
    await pool.query("UPDATE report_runs SET claim_expires_at = now() - interval '1 second' WHERE company_id = $1", [
      world.companyId,
    ]);
    const later = new Date();
    const [expired] = await world.scope(() => listClaimableScheduledRuns(world.grant, later));
    const second = defined(await world.scope(() => claimScheduledRun(expired, world.grant, later)), "second");
    expect(second).not.toBeNull();
    expect(second.token).not.toBe(first.token);
    const command = scheduledCommand({ ...due, versionId: world.versionId }, new Date(first.scheduledFor));
    const context = { companyId: world.companyId, actorId: world.actorId, grant: world.grant };
    await expect(
      world.scope(() => db.transaction((tx) => assertScheduledClaim(tx, context, command, first)))
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      world.scope(() => db.transaction((tx) => assertScheduledClaim(tx, context, command, second)))
    ).resolves.toBeTruthy();
  });

  it("hands a queued delivery to exactly one of two competing senders", async () => {
    const world = await seedWorld();
    const { runId, artifactSha256 } = await validatedScheduledRun(world);
    const queued = await world.scope(() => queueScheduledReportDelivery(runId, world.grant));
    expect(queued).toHaveLength(1);
    // Queueing again is idempotent.
    expect(await world.scope(() => queueScheduledReportDelivery(runId, world.grant))).toEqual([]);
    const [candidate] = await world.scope(() => listDueReportDeliveries(world.grant));
    const results = await Promise.allSettled([
      world.scope(() => claimReportDelivery(candidate, "synthetic-sender", world.grant, artifactSha256)),
      world.scope(() => claimReportDelivery(candidate, "synthetic-sender", world.grant, artifactSha256)),
    ]);
    const claims = results.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
    expect(claims).toHaveLength(1);
    const { rows: attempts } = await pool.query(
      "SELECT attempt_no, outcome FROM report_delivery_attempts WHERE company_id = $1",
      [world.companyId]
    );
    expect(attempts).toEqual([{ attempt_no: 1, outcome: "started" }]);

    // Only the claim holder can record the outcome, and only once.
    const finishes = await Promise.allSettled([
      world.scope(() =>
        finishReportDelivery(claims[0], { outcome: "accepted", messageId: "synthetic-message-1" }, world.grant)
      ),
      world.scope(() =>
        finishReportDelivery(claims[0], { outcome: "accepted", messageId: "synthetic-message-1" }, world.grant)
      ),
    ]);
    expect(finishes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(finishes.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
    const { rows } = await pool.query("SELECT state FROM report_deliveries WHERE company_id = $1", [world.companyId]);
    expect(rows).toEqual([{ state: "accepted" }]);
  });

  it("marks an expired send lease uncertain and never resends or retries it", async () => {
    const world = await seedWorld();
    const { runId, artifactSha256 } = await validatedScheduledRun(world);
    await world.scope(() => queueScheduledReportDelivery(runId, world.grant));
    const [candidate] = await world.scope(() => listDueReportDeliveries(world.grant));
    const claim = await world.scope(() =>
      claimReportDelivery(candidate, "synthetic-sender", world.grant, artifactSha256)
    );
    expect(claim).not.toBeNull();
    // Still inside the lease: not expired.
    expect(await world.scope(() => expireReportDelivery(candidate, world.grant))).toBe(false);
    await pool.query(
      "UPDATE report_deliveries SET claim_expires_at = now() - interval '1 second' WHERE company_id = $1",
      [world.companyId]
    );
    expect(await world.scope(() => expireReportDelivery(candidate, world.grant))).toBe(true);
    const { rows } = await pool.query(
      "SELECT d.state, a.outcome, a.error_code FROM report_deliveries d JOIN report_delivery_attempts a ON a.company_id = d.company_id AND a.delivery_id = d.id WHERE d.company_id = $1",
      [world.companyId]
    );
    expect(rows).toEqual([{ state: "uncertain", outcome: "uncertain", error_code: "SEND_LEASE_EXPIRED" }]);
    // The crashed sender's late result is refused, nothing is due, and a manual retry is refused.
    await expect(
      world.scope(() =>
        finishReportDelivery(
          defined(claim, "claim"),
          { outcome: "accepted", messageId: "synthetic-message-2" },
          world.grant
        )
      )
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await world.scope(() => listDueReportDeliveries(world.grant))).toHaveLength(0);
    expect(
      await world.scope(() => claimReportDelivery(candidate, "synthetic-sender", world.grant, artifactSha256))
    ).toBeNull();
    await expect(
      world.scope(() => retryFailedReportDelivery({ runId, deliveryId: candidate.id }, world.grant))
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("keeps an expired artifact while its delivery is active and removes it only after a terminal outcome", async () => {
    const world = await seedWorld();
    const maintenance = { actorId: world.actorId, canMaintainArchive: async (id: number) => id === world.companyId };
    const { runId, artifactSha256 } = await validatedScheduledRun(world);
    await world.scope(() => queueScheduledReportDelivery(runId, world.grant));
    const [candidate] = await world.scope(() => listDueReportDeliveries(world.grant));
    const claim = await world.scope(() =>
      claimReportDelivery(candidate, "synthetic-sender", world.grant, artifactSha256)
    );
    expect(claim).not.toBeNull();
    const { rows: artifacts } = await pool.query(
      "UPDATE report_artifacts SET created_at = now() - interval '2 days', expires_at = now() - interval '1 second' WHERE company_id = $1 AND kind = 'generated' RETURNING storage_key",
      [world.companyId]
    );
    expect(artifacts).toHaveLength(1);
    const key = artifacts[0].storage_key as string;

    const protectedSweep = await world.scope(() => sweepExpiredReportArtifacts(maintenance, store));
    expect(protectedSweep).toMatchObject({ removed: 0, protected: 1, failed: 0 });
    await expect(store.get({ companyId: world.companyId, key, maxBytes: 10 * 1024 * 1024 })).resolves.toBeTruthy();

    await world.scope(() =>
      finishReportDelivery(
        defined(claim, "claim"),
        { outcome: "failed", code: "SYNTHETIC_PROVIDER_REJECTED" },
        world.grant
      )
    );
    const removedSweep = await world.scope(() => sweepExpiredReportArtifacts(maintenance, store));
    expect(removedSweep).toMatchObject({ removed: 1, protected: 0, failed: 0 });
    await expect(store.get({ companyId: world.companyId, key, maxBytes: 10 * 1024 * 1024 })).rejects.toBeTruthy();
    // Run and delivery history remain after the file is gone.
    const { rows } = await pool.query(
      "SELECT r.state AS run_state, d.state AS delivery_state, a.deleted_at IS NOT NULL AS tombstoned FROM report_runs r JOIN report_deliveries d ON d.company_id = r.company_id AND d.run_id = r.id JOIN report_artifacts a ON a.company_id = r.company_id AND a.id = r.artifact_id WHERE r.company_id = $1",
      [world.companyId]
    );
    expect(rows).toEqual([{ run_state: "validated", delivery_state: "failed", tombstoned: true }]);
  });

  it("never lets a delivery claim and a retention sweep both win the same expired artifact", async () => {
    const world = await seedWorld();
    const maintenance = { actorId: world.actorId, canMaintainArchive: async (id: number) => id === world.companyId };
    const { runId, artifactSha256 } = await validatedScheduledRun(world);
    await world.scope(() => queueScheduledReportDelivery(runId, world.grant));
    const [candidate] = await world.scope(() => listDueReportDeliveries(world.grant));
    await pool.query(
      "UPDATE report_artifacts SET created_at = now() - interval '2 days', expires_at = now() - interval '1 second' WHERE company_id = $1 AND kind = 'generated'",
      [world.companyId]
    );
    const [claimed, swept] = await Promise.allSettled([
      world.scope(() => claimReportDelivery(candidate, "synthetic-sender", world.grant, artifactSha256)),
      world.scope(() => sweepExpiredReportArtifacts(maintenance, store)),
    ]);
    const claimWon = claimed.status === "fulfilled" && !!claimed.value;
    const removed = swept.status === "fulfilled" ? swept.value.removed : 0;
    // An expired artifact is not deliverable, and a queued delivery protects it from removal.
    expect(claimWon).toBe(false);
    expect(removed).toBe(0);
    expect(claimed.status).toBe("rejected");
    expect(["NOT_FOUND", "FORBIDDEN"]).toContain(
      claimed.status === "rejected" ? (claimed.reason as { code?: string }).code : undefined
    );
  });
});
