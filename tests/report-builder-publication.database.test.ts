/**
 * Complete publication and archive journey through the authenticated API.
 * Uses the real migrated schema in a rolled-back synthetic world, with a
 * temporary encrypted volume. Never enables a scheduler or calls a provider.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";

const FLAGS = [
  "REPORT_BUILDER_ENABLED",
  "REPORT_BUILDER_PILOT_USER_IDS",
  "REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED",
  "REPORT_BUILDER_STORAGE_ROOT",
  "REPORT_BUILDER_STORAGE_KEY_HEX",
] as const;
const saved = Object.fromEntries(FLAGS.map((flag) => [flag, process.env[flag]]));
let storageRoot = "";

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Report publication tests require an isolated localhost test database");
  }
  storageRoot = await mkdtemp(join(tmpdir(), "report-publication-"));
  await chmod(storageRoot, 0o700);
  await writeFile(join(storageRoot, ".report-builder-volume"), "report-builder-private-v1\n", { mode: 0o600 });
  process.env.REPORT_BUILDER_STORAGE_ROOT = storageRoot;
  process.env.REPORT_BUILDER_STORAGE_KEY_HEX = randomBytes(32).toString("hex");
});

afterEach(() => {
  for (const flag of FLAGS.slice(0, 3)) {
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
  version: 1,
  origin: "blank",
  importReview: "not-required",
  bindings: [],
  worksheets: [
    {
      key: "summary",
      name: "Summary",
      sections: [
        { key: "title", kind: "label", anchor: { row: 1, column: 1 }, text: "Synthetic publication" },
        {
          key: "amount",
          kind: "formula",
          anchor: { row: 2, column: 2 },
          formula: {
            unit: { kind: "currency", code: "USD" },
            instructions: [{ key: "value", op: "constant", value: "12.50", unit: { kind: "currency", code: "USD" } }],
            result: "value",
          },
        },
      ],
    },
  ],
});

const call = (world: FactoryWorld, path: string, input: unknown) =>
  world.agent.post(`/api/report-builder/${path}`).send({ input });

async function asPilot(world: FactoryWorld) {
  process.env.REPORT_BUILDER_ENABLED = "true";
  process.env.REPORT_BUILDER_PILOT_USER_IDS = world.userId;
  process.env.REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED = "true";
  await world.setRole("Developer");
}

function generate(world: FactoryWorld, templateId: string, versionId: string, mode: "preview" | "manual") {
  return call(world, "runs/generate", { templateId, versionId, reportingDate: "2026-11-24", timezone: "UTC", mode });
}

function download(world: FactoryWorld, runId: string) {
  return world.agent
    .post("/api/report-builder/runs/download")
    .send({ input: { runId } })
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    });
}

describe("Report publication and archive API (real app, disposable database)", () => {
  it("publishes an exact preview, generates and compares a manual file, then preserves archive access", async () => {
    await withFactoryWorld(async (world) => {
      await asPilot(world);
      const created = await call(world, "templates/create", { name: "Synthetic publication", definition });
      expect(created.status).toBe(200);
      const templateId: string = created.body.template.id;
      const versionId: string = created.body.version.id;

      expect((await generate(world, templateId, versionId, "manual")).status).toBe(409);
      const preview = await generate(world, templateId, versionId, "preview");
      expect(preview.status).toBe(200);
      expect(preview.body.previewReady).toBe(true);
      expect(preview.body.quality.warningCount).toBe(0);

      const published = await call(world, "templates/publish", {
        templateId,
        expectedLatestVersionId: versionId,
        previewRunId: preview.body.runId,
        acknowledgeWarnings: false,
      });
      expect(published.status).toBe(200);
      expect(published.body).toMatchObject({ id: versionId, state: "published" });

      const run = await generate(world, templateId, versionId, "manual");
      expect(run.status).toBe(200);
      expect(run.body).toMatchObject({ mode: "manual", state: "validated", previewReady: false });
      expect(run.body.issues).toEqual([]);
      const runId: string = run.body.runId;
      const digest: string = run.body.artifactSha256;
      const file = await download(world, runId);
      expect(file.status).toBe(200);
      expect(file.headers["cache-control"]).toContain("no-store");
      expect(file.headers["x-report-sha256"]).toBe(digest);
      expect(Buffer.isBuffer(file.body)).toBe(true);
      expect(createHash("sha256").update(file.body).digest("hex")).toBe(digest);

      const metadata = Buffer.from(
        JSON.stringify({
          runId,
          reportingDate: "2026-11-24",
          timezone: "UTC",
          confirmSameScopeAndBasis: true,
          checks: [
            {
              key: "amount",
              original: { sheet: "Summary", address: "B2" },
              generated: { sheet: "Summary", address: "B2" },
              unit: { kind: "currency", code: "USD" },
              tolerance: "0",
            },
          ],
        })
      );
      const header = Buffer.alloc(4);
      header.writeUInt32BE(metadata.length);
      const compared = await world.agent
        .post("/api/report-builder/runs/compare-original")
        .set("Content-Type", "application/octet-stream")
        .send(Buffer.concat([header, metadata, file.body]));
      expect(compared.status).toBe(200);
      expect(compared.body.counts).toEqual({ match: 1, difference: 0, unavailable: 0 });
      expect(compared.body.originalSha256).toBe(digest);
      expect(compared.body.artifactSha256).toBe(digest);
      expect(compared.body.checks[0]).toMatchObject({ originalValue: "12.5", generatedValue: "12.5", difference: "0" });

      const history = await call(world, "history/detail", { runId });
      expect(history.status).toBe(200);
      expect(history.body.artifact).toMatchObject({ state: "available", sha256: digest });
      expect(history.body.issues).toContainEqual({ code: "QUALITY_GATE_PASSED", severity: "pass", worksheetKey: null });
      expect(JSON.stringify(history.body)).not.toContain("storageKey");

      const latest = await call(world, "templates/read", { templateId, versionId });
      expect(latest.status).toBe(200);
      const archived = await call(world, "templates/archive", {
        templateId,
        expectedUpdatedAt: latest.body.template.updatedAt,
        archived: true,
      });
      expect(archived.status).toBe(200);
      expect((await generate(world, templateId, versionId, "manual")).status).toBe(409);
      const original = await download(world, runId);
      expect(original.status).toBe(200);
      expect(createHash("sha256").update(original.body).digest("hex")).toBe(digest);
      expect(original.body.equals(file.body)).toBe(true);
    });
  });

  it("refuses missing, another template's and stale-version preview evidence before publishing", async () => {
    await withFactoryWorld(async (world) => {
      await asPilot(world);
      const first = await call(world, "templates/create", { name: "Synthetic first", definition });
      const second = await call(world, "templates/create", { name: "Synthetic second", definition });
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      const templateId: string = first.body.template.id;
      const versionId: string = first.body.version.id;
      const preview = await generate(world, templateId, versionId, "preview");
      expect(preview.body.previewReady).toBe(true);

      const publish = (owner: string, version: string, previewRunId: string) =>
        call(world, "templates/publish", { templateId: owner, expectedLatestVersionId: version, previewRunId });
      expect((await publish(templateId, versionId, randomUUID())).status).toBe(409);
      expect((await publish(second.body.template.id, second.body.version.id, preview.body.runId)).status).toBe(409);

      const nextDefinition = structuredClone(definition);
      nextDefinition.worksheets[0].name = "Revised";
      const savedDraft = await call(world, "templates/save", {
        templateId,
        expectedLatestVersionId: versionId,
        definition: nextDefinition,
        sourceArtifactId: null,
      });
      expect(savedDraft.status).toBe(200);
      const nextVersionId: string = savedDraft.body.id;
      expect((await publish(templateId, versionId, preview.body.runId)).status).toBe(409);
      expect((await publish(templateId, nextVersionId, preview.body.runId)).status).toBe(409);
      expect((await generate(world, templateId, nextVersionId, "manual")).status).toBe(409);

      const fresh = await generate(world, templateId, nextVersionId, "preview");
      expect(fresh.body.previewReady).toBe(true);
      const accepted = await publish(templateId, nextVersionId, fresh.body.runId);
      expect(accepted.status).toBe(200);
      expect(accepted.body).toMatchObject({ id: nextVersionId, state: "published" });
    });
  });
});
