/** A Report Builder pilot user on a rolled-back company, with a private storage volume. */
import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, vi } from "vitest";
import { blankTemplateDefinition, templateDefinitionSchema } from "../../shared/reportBuilder/templateDefinition";
import type { FactoryWorld } from "./rolledBackFactoryApp";

/** The report store is configured once per process, so one volume serves a whole test file. */
export async function reportVolume() {
  const root = await mkdtemp(join(tmpdir(), "report-pilot-"));
  await chmod(root, 0o700);
  await writeFile(join(root, ".report-builder-volume"), "report-builder-private-v1\n", { mode: 0o600 });
  const key = randomBytes(32).toString("hex");
  return {
    root,
    enable: () => {
      vi.stubEnv("REPORT_BUILDER_ENABLED", "true");
      vi.stubEnv("REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED", "true");
      vi.stubEnv("REPORT_BUILDER_STORAGE_ROOT", root);
      vi.stubEnv("REPORT_BUILDER_STORAGE_KEY_HEX", key);
    },
    writePolicy: (policy: unknown) =>
      writeFile(join(root, ".report-builder-automation.json"), JSON.stringify(policy), { mode: 0o600 }),
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

export const labelDefinition = templateDefinitionSchema.parse({
  ...blankTemplateDefinition(),
  worksheets: [
    {
      key: "sheet",
      name: "Summary",
      sections: [{ kind: "label", key: "title", anchor: { row: 1, column: 1 }, text: "Synthetic report" }],
    },
  ],
});

export function reportPilot(w: FactoryWorld) {
  const call = (path: string, input: unknown) => w.agent.post(`/api/report-builder/${path}`).send({ input });
  const ok = async (path: string, input: unknown) => {
    const res = await call(path, input);
    expect(res.status, `${path}: ${res.text}`).toBe(200);
    return res.body;
  };
  const refused = async (path: string, input: unknown) => {
    const res = await call(path, input);
    return `${res.status} ${res.body.code}`;
  };
  const publish = async (name: string, definition: unknown = labelDefinition) => {
    const created = await ok("templates/create", { name, definition });
    const templateId: string = created.template.id;
    const versionId: string = created.version.id;
    const preview = await ok("runs/generate", {
      templateId,
      versionId,
      reportingDate: "2026-11-24",
      timezone: "UTC",
      mode: "preview",
    });
    await ok("templates/publish", {
      templateId,
      expectedLatestVersionId: versionId,
      previewRunId: preview.runId,
      acknowledgeWarnings: false,
    });
    return { templateId, versionId };
  };
  return { call, ok, refused, publish };
}
