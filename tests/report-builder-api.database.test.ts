/**
 * Phase 25: the Report Builder HTTP API end to end against the real app,
 * real authentication and the migrated PostgreSQL schema. Each world is one
 * rolled-back transaction (tests/helpers/rolledBackFactoryApp.ts).
 *
 * Covers: flags off, wrong role, explicit pilot opt-in, strict input schemas,
 * template create/list/read/save/duplicate, stale optimistic revisions,
 * account search, cross-company denial, permission revocation, malformed
 * upload, preview generation and byte-identical download. Synthetic data only.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { blankTemplateDefinition, templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";

const FLAGS = [
  "REPORT_BUILDER_ENABLED",
  "REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED",
  "REPORT_BUILDER_STORAGE_ROOT",
  "REPORT_BUILDER_STORAGE_KEY_HEX",
] as const;
const saved = Object.fromEntries(FLAGS.map((flag) => [flag, process.env[flag]]));
let storageRoot = "";

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("Report Builder API tests require an isolated localhost test database");
  }
  storageRoot = await mkdtemp(join(tmpdir(), "report-builder-api-"));
  await chmod(storageRoot, 0o700);
  await writeFile(join(storageRoot, ".report-builder-volume"), "report-builder-private-v1\n", { mode: 0o600 });
  process.env.REPORT_BUILDER_STORAGE_ROOT = storageRoot;
  process.env.REPORT_BUILDER_STORAGE_KEY_HEX = randomBytes(32).toString("hex");
});
afterEach(() => {
  for (const flag of ["REPORT_BUILDER_ENABLED", "REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED"] as const) {
    if (saved[flag] === undefined) delete process.env[flag];
    else process.env[flag] = saved[flag];
  }
});
afterAll(async () => {
  for (const flag of FLAGS) {
    if (saved[flag] === undefined) delete process.env[flag];
    else process.env[flag] = saved[flag];
  }
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
});

const definition = templateDefinitionSchema.parse({
  ...blankTemplateDefinition(),
  worksheets: [
    {
      key: "sheet",
      name: "Summary",
      sections: [{ kind: "label", key: "title", anchor: { row: 1, column: 1 }, text: "Synthetic pilot report" }],
    },
  ],
});

const call = (world: FactoryWorld, path: string, input: unknown) =>
  world.agent.post(`/api/report-builder/${path}`).send({ input });

// Settings > Users toggles this per user and company; the synthetic admin starts with it.
async function setReportAccess(world: FactoryWorld, enabled: boolean) {
  await world.q(
    "DELETE FROM user_security_permissions WHERE user_id = $1 AND company_id = $2 AND permission = 'reports.builder.use'",
    [world.userId, world.companyId]
  );
  if (enabled)
    await world.q(
      "INSERT INTO user_security_permissions (user_id, company_id, permission, granted_by) VALUES ($1, $2, 'reports.builder.use', $1)",
      [world.userId, world.companyId]
    );
}

async function asPilot(world: FactoryWorld) {
  process.env.REPORT_BUILDER_ENABLED = "true";
  await setReportAccess(world, true);
  await world.setRole("Developer");
}

describe("Report Builder API (real app, rolled-back database)", () => {
  it("is invisible while disabled and for users whose Report Builder access is off", async () => {
    await withFactoryWorld(async (world) => {
      await world.setRole("Developer");
      delete process.env.REPORT_BUILDER_ENABLED;
      let res = await call(world, "catalog", {});
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ code: "REPORT_BUILDER_UNAVAILABLE" });
      process.env.REPORT_BUILDER_ENABLED = "true";
      await setReportAccess(world, false);
      res = await call(world, "catalog", {});
      expect(res.status).toBe(404);
      await setReportAccess(world, true);
      expect((await call(world, "catalog", {})).status).toBe(200);
    });
  });

  it("requires an unrestricted Developer or Admin membership even for a listed actor", async () => {
    await withFactoryWorld(async (world) => {
      process.env.REPORT_BUILDER_ENABLED = "true";
      await setReportAccess(world, true);
      await world.setRole("Manager");
      const res = await call(world, "catalog", {});
      // The route-access layer refuses a non-pilot role before the pilot grant runs.
      expect(res.status).toBe(403);
      expect(["OPERATIONAL_ROLE_DENIED", "FORBIDDEN"]).toContain(res.body.code);
      expect(JSON.stringify(res.body)).not.toContain("sources");
      await world.setRole("Admin");
      expect((await call(world, "catalog", {})).status).toBe(200);
    });
  });

  it("creates, reads, saves and duplicates a template with optimistic revision fencing", async () => {
    await withFactoryWorld(async (world) => {
      await asPilot(world);
      const catalog = await call(world, "catalog", {});
      expect(catalog.status).toBe(200);
      expect(catalog.body.validatedOutputEnabled).toBe(false);
      expect(catalog.body.sources.length).toBeGreaterThan(10);

      const strict = await call(world, "templates/list", { unexpected: true });
      expect(strict.status).toBe(400);

      const created = await call(world, "templates/create", { name: "Synthetic pilot", definition });
      expect(created.status).toBe(200);
      const templateId: string = created.body.template.id;
      const firstVersion: string = created.body.version.id;

      const listed = await call(world, "templates/list", {});
      expect(listed.status).toBe(200);
      expect(JSON.stringify(listed.body)).toContain(templateId);

      const read = await call(world, "templates/read", { templateId, versionId: firstVersion });
      expect(read.status).toBe(200);
      expect(read.body.definition).toEqual(definition);
      expect(read.body.readinessIssues).toEqual([]);

      const stale = await call(world, "templates/save", {
        templateId,
        expectedLatestVersionId: randomUUID(),
        definition,
        sourceArtifactId: null,
      });
      expect(stale.status).toBe(409);

      const saved1 = await call(world, "templates/save", {
        templateId,
        expectedLatestVersionId: firstVersion,
        definition,
        sourceArtifactId: null,
      });
      expect(saved1.status).toBe(200);
      const secondVersion: string = saved1.body.id ?? saved1.body.version?.id;
      expect(secondVersion).toBeTruthy();
      expect(secondVersion).not.toBe(firstVersion);

      // The first version is no longer the latest: a second editor with the old view is fenced.
      const replay = await call(world, "templates/save", {
        templateId,
        expectedLatestVersionId: firstVersion,
        definition,
        sourceArtifactId: null,
      });
      expect(replay.status).toBe(409);

      const copy = await call(world, "templates/duplicate", {
        templateId,
        sourceVersionId: secondVersion,
        name: "Synthetic copy",
      });
      expect(copy.status).toBe(200);
      expect(copy.body.template.id).not.toBe(templateId);
      const copyRead = await call(world, "templates/read", {
        templateId: copy.body.template.id,
        versionId: copy.body.version.id,
      });
      expect(copyRead.body.definition).toEqual(definition);

      // Publication stays closed while validated output is not enabled.
      const publish = await call(world, "templates/publish", {
        templateId,
        expectedLatestVersionId: secondVersion,
        previewRunId: randomUUID(),
      });
      expect([403, 409]).toContain(publish.status);
    });
  });

  it("searches own-company accounts and denies other companies and revoked actors", async () => {
    await withFactoryWorld(async (world) => {
      await asPilot(world);
      const ledgerId = await world.one(
        "INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Synthetic pilot cash', 'Asset') RETURNING id",
        [world.companyId, `${world.tag}PC`]
      );
      const search = await call(world, "accounts/search", {
        companyId: world.companyId,
        accountKind: "ledger",
        query: "pilot",
      });
      expect(search.status).toBe(200);
      expect(search.body.items.map((item: { accountId: number }) => item.accountId)).toContain(ledgerId);

      const other = await world.one(
        "INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id",
        [`${world.tag}O`]
      );
      const denied = await call(world, "accounts/search", { companyId: other, accountKind: "ledger" });
      expect(denied.status).toBe(403);
      expect(JSON.stringify(denied.body)).not.toContain("Synthetic");

      // A forged cursor is rejected rather than reinterpreted.
      const forged = await call(world, "accounts/search", {
        companyId: world.companyId,
        accountKind: "ledger",
        cursor: "x".repeat(40),
      });
      expect(forged.status).toBeGreaterThanOrEqual(400);

      // Turning the switch off in Settings takes effect on the next request.
      await setReportAccess(world, false);
      expect((await call(world, "accounts/search", { companyId: world.companyId, accountKind: "ledger" })).status).toBe(
        404
      );
      await setReportAccess(world, true);
      await world.setRole("Manager");
      expect((await call(world, "accounts/search", { companyId: world.companyId, accountKind: "ledger" })).status).toBe(
        403
      );
    });
  });

  it("rejects malformed workbook uploads without creating a template", async () => {
    await withFactoryWorld(async (world) => {
      await asPilot(world);
      const res = await world.agent
        .post("/api/report-builder/templates/import?name=Malformed")
        .set("Content-Type", "application/octet-stream")
        .send(Buffer.from("PK\u0003\u0004 not really a workbook"));
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      const listed = await call(world, "templates/list", {});
      expect(listed.body.items ?? listed.body).toHaveLength(0);
    });
  });

  it("marks the ERP page access answer only when this user can open the Report Builder", async () => {
    await withFactoryWorld(async (world) => {
      const marked = async () => (await world.agent.get("/api/my-erp-pages")).body.reportBuilderAvailable;
      await asPilot(world);
      expect(await marked()).toBe(true);
      await setReportAccess(world, false);
      expect(await marked()).toBeUndefined();
      await setReportAccess(world, true);
      await world.setRole("Manager");
      expect(await marked()).toBeUndefined();
      await world.setRole("Admin");
      expect(await marked()).toBe(true);
      delete process.env.REPORT_BUILDER_ENABLED;
      expect(await marked()).toBeUndefined();
    });
  });

  it("reports missing private storage with its own code instead of a generic failure", async () => {
    await withFactoryWorld(async (world) => {
      await asPilot(world);
      const root = process.env.REPORT_BUILDER_STORAGE_ROOT;
      delete process.env.REPORT_BUILDER_STORAGE_ROOT;
      try {
        const res = await world.agent
          .post("/api/report-builder/templates/import?name=No%20storage")
          .set("Content-Type", "application/octet-stream")
          .send(Buffer.from("PK\u0003\u0004 any bytes"));
        expect(res.status).toBe(503);
        expect(res.body.code).toBe("STORAGE_UNAVAILABLE");
        expect(JSON.stringify(res.body)).not.toContain("Private");
      } finally {
        process.env.REPORT_BUILDER_STORAGE_ROOT = root;
      }
      const listed = await call(world, "templates/list", {});
      expect(listed.body.items ?? listed.body).toHaveLength(0);
    });
  });

  it("generates a preview and downloads the identical encrypted-at-rest artifact", async () => {
    await withFactoryWorld(async (world) => {
      await asPilot(world);
      const created = await call(world, "templates/create", { name: "Synthetic preview", definition });
      expect(created.status).toBe(200);
      const run = await call(world, "runs/generate", {
        templateId: created.body.template.id,
        versionId: created.body.version.id,
        reportingDate: "2026-11-24",
        timezone: "Asia/Beirut",
        mode: "preview",
      });
      expect(run.status).toBe(200);
      expect(run.body.mode).toBe("preview");
      expect(run.body.issues.some((issue: { severity: string }) => issue.severity === "error")).toBe(false);
      expect(run.body.previewReady).toBe(true);
      const sha: string = run.body.artifactSha256;
      expect(sha).toMatch(/^[0-9a-f]{64}$/);

      const page = await call(world, "runs/preview", { runId: run.body.runId, sheetIndex: 0 });
      expect(page.status).toBe(200);
      expect(JSON.stringify(page.body)).toContain("Synthetic pilot report");

      const download = await world.agent
        .post("/api/report-builder/runs/download")
        .send({ input: { runId: run.body.runId } })
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => done(null, Buffer.concat(chunks)));
        });
      expect(download.status).toBe(200);
      expect(download.headers["x-report-sha256"]).toBe(sha);
      expect(download.headers["cache-control"]).toContain("no-store");
      const bytes = download.body as Buffer;
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha);
      expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");

      // Manual (validated) generation stays closed without the separate opt-in.
      const manual = await call(world, "runs/generate", {
        templateId: created.body.template.id,
        versionId: created.body.version.id,
        reportingDate: "2026-11-24",
        timezone: "Asia/Beirut",
        mode: "manual",
      });
      expect([403, 409]).toContain(manual.status);
    });
  });
});
