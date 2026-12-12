import { beforeEach, describe, expect, it, vi } from "vitest";
import { blankTemplateDefinition, templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import type { TemplateGrant } from "../server/services/reportBuilder/templateAccess";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  getTemplate: vi.fn(),
  latest: vi.fn(),
  getVersion: vi.fn(),
  validateArtifact: vi.fn(),
  insertTemplate: vi.fn(),
  insertDraft: vi.fn(),
  publish: vi.fn(),
  updateTemplate: vi.fn(),
  disableSchedules: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction: mocks.transaction } }));
vi.mock("../server/services/reportBuilder/source-engine/sourceEngine", () => ({
  assertIndependentReportTransaction: vi.fn(),
  listReportSourceDescriptors: () => [],
}));
vi.mock("../server/services/reportBuilder/automation-grant/templateRepository", () => ({
  TemplateRepository: class {
    getTemplate = mocks.getTemplate;
    latest = mocks.latest;
    getVersion = mocks.getVersion;
    validateArtifact = mocks.validateArtifact;
    insertTemplate = mocks.insertTemplate;
    insertDraft = mocks.insertDraft;
    publish = mocks.publish;
    updateTemplate = mocks.updateTemplate;
    disableSchedules = mocks.disableSchedules;
    audit = mocks.audit;
  },
  readDefinition: (version: { definition: unknown }) => version.definition,
  assertDefinitionSize: vi.fn(),
  summarizeVersion: ({ definition: _d, sourceArtifactId: _a, ...rest }: Record<string, unknown>) => rest,
}));
vi.mock("../server/services/reportBuilder/template-lifecycle/publicationQuality", () => ({
  readPublicationEvidence: vi.fn(async () => ({
    runId: "preview",
    artifactId: "artifact",
    artifactSha256: "a".repeat(64),
    quality: { version: 1, warningCount: 0 },
  })),
}));
import {
  archiveReportTemplate,
  createReportTemplate,
  duplicateReportTemplate,
  publishReportTemplate,
  restoreReportTemplateVersion,
  saveReportTemplateDraft,
} from "../server/services/reportBuilder/template-lifecycle/templateLifecycle";

const id = "00000000-0000-4000-8000-000000000001";
const versionId = "00000000-0000-4000-8000-000000000002";
const newId = "00000000-0000-4000-8000-000000000003";
const priorId = "00000000-0000-4000-8000-000000000004";
const definition = templateDefinitionSchema.parse({
  ...blankTemplateDefinition(),
  worksheets: [
    {
      key: "sheet",
      name: "Summary",
      sections: [{ kind: "label", key: "title", anchor: { row: 1, column: 1 }, text: "Synthetic" }],
    },
  ],
});
function withManualBinding(ownerTemplateId: string) {
  return templateDefinitionSchema.parse({
    ...definition,
    bindings: [
      {
        key: "inputs",
        source: "manual-inputs",
        companyIds: [1],
        period: { mode: "report-date" },
        manualInputs: { templateId: ownerTemplateId, entries: [{ key: "budget", kind: "text" }] },
      },
    ],
  });
}
const template = { id, companyId: 1, archived: false, retentionDays: 365, updatedAt: new Date("2026-11-24T10:00:00Z") };
const version = {
  id: versionId,
  templateId: id,
  companyId: 1,
  versionNo: 4,
  state: "draft",
  definition,
  sourceArtifactId: null,
};
const grant: TemplateGrant = {
  actorId: "test",
  canManage: async () => true,
  canUseArtifact: async () => true,
  canBindSource: async () => true,
  validateForPublish: async () => ({ ok: true }),
};
const scope = <T>(work: () => T) => runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1), work);
const edit = { templateId: id, expectedLatestVersionId: versionId, definition, sourceArtifactId: null };
const publish = { templateId: id, expectedLatestVersionId: versionId, previewRunId: priorId };

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.transaction.mockImplementation((work) => work({}));
  mocks.getTemplate.mockResolvedValue(template);
  mocks.latest.mockResolvedValue(version);
  mocks.getVersion.mockResolvedValue({ ...version, id: priorId, versionNo: 2, state: "published" });
  mocks.insertTemplate.mockResolvedValue({ ...template, id: newId });
  mocks.insertDraft.mockImplementation(async (templateId, versionNo, definition, sourceArtifactId) => ({
    ...version,
    id: newId,
    templateId,
    versionNo,
    definition,
    sourceArtifactId,
  }));
  mocks.publish.mockResolvedValue({ ...version, state: "published" });
  mocks.updateTemplate.mockImplementation(async (row, changes) => ({ ...row, ...changes }));
  mocks.disableSchedules.mockResolvedValue(2);
});

describe("template lifecycle service", () => {
  it("creates a new blank template and initial audited draft", async () => {
    const result = await scope(() => createReportTemplate({ name: "Daily" }, grant));
    expect(result.version.versionNo).toBe(1);
    expect(mocks.insertTemplate).toHaveBeenCalledWith("Daily", 365);
    expect(mocks.insertDraft).toHaveBeenCalledWith(newId, 1, blankTemplateDefinition(), null);
    expect(mocks.audit).toHaveBeenCalledWith(newId, "created", expect.anything());
  });
  it("appends a draft instead of mutating any previous version", async () => {
    const result = await scope(() => saveReportTemplateDraft(edit, grant));
    expect(result.versionNo).toBe(5);
    expect(mocks.getTemplate).toHaveBeenCalledWith(id, true);
    expect(mocks.insertDraft).toHaveBeenCalledWith(id, 5, definition, null);
    expect(mocks.publish).not.toHaveBeenCalled();
  });
  it("rejects stale editor versions without writes", async () => {
    await expect(
      scope(() => saveReportTemplateDraft({ ...edit, expectedLatestVersionId: priorId }, grant))
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.insertDraft).not.toHaveBeenCalled();
  });
  it("requires a configured and successful publication validator", async () => {
    await expect(
      scope(() => publishReportTemplate(publish, { ...grant, validateForPublish: undefined }))
    ).rejects.toMatchObject({ code: "NOT_READY" });
    await expect(
      scope(() => publishReportTemplate(publish, { ...grant, validateForPublish: async () => ({ ok: false }) }))
    ).rejects.toMatchObject({ code: "NOT_READY" });
    expect(mocks.publish).not.toHaveBeenCalled();
  });
  it("rechecks validated draft under lock and never changes schedule pins", async () => {
    const result = await scope(() => publishReportTemplate(publish, grant));
    expect(result.state).toBe("published");
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    expect(mocks.getTemplate).toHaveBeenLastCalledWith(id, true);
    expect(mocks.disableSchedules).not.toHaveBeenCalled();
  });
  it("rejects publication if a new draft appears during validation", async () => {
    mocks.latest.mockResolvedValueOnce(version).mockResolvedValueOnce({ ...version, id: newId });
    await expect(scope(() => publishReportTemplate(publish, grant))).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.publish).not.toHaveBeenCalled();
  });
  it("duplicates only the definition into a new draft and does not copy schedules", async () => {
    const result = await scope(() =>
      duplicateReportTemplate({ templateId: id, sourceVersionId: priorId, name: "Copy" }, grant)
    );
    expect(result.template.id).toBe(newId);
    expect(mocks.insertDraft).toHaveBeenCalledWith(newId, 1, definition, null);
    expect(mocks.disableSchedules).not.toHaveBeenCalled();
  });
  it("re-points a duplicated manual-input binding at the copy instead of the original values", async () => {
    const manual = withManualBinding(id);
    mocks.getVersion.mockResolvedValue({
      ...version,
      id: priorId,
      versionNo: 2,
      state: "published",
      definition: manual,
    });
    await scope(() => duplicateReportTemplate({ templateId: id, sourceVersionId: priorId, name: "Copy" }, grant));
    const copied = mocks.insertDraft.mock.calls.at(-1)?.[2] as typeof manual;
    expect(copied.bindings[0].manualInputs?.templateId).toBe(newId);
    expect(manual.bindings[0].manualInputs?.templateId).toBe(id);
  });
  it("refuses to save, create or restore a binding that reads another template's manual inputs", async () => {
    const foreign = withManualBinding(priorId);
    await expect(scope(() => saveReportTemplateDraft({ ...edit, definition: foreign }, grant))).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
    await expect(
      scope(() => createReportTemplate({ name: "New", definition: withManualBinding(id) }, grant))
    ).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
    mocks.getVersion.mockResolvedValue({
      ...version,
      id: priorId,
      versionNo: 2,
      state: "published",
      definition: foreign,
    });
    await expect(
      scope(() =>
        restoreReportTemplateVersion(
          { templateId: id, expectedLatestVersionId: versionId, sourceVersionId: priorId },
          grant
        )
      )
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    expect(mocks.insertDraft).not.toHaveBeenCalled();
    await scope(() => saveReportTemplateDraft({ ...edit, definition: withManualBinding(id) }, grant));
    expect(mocks.insertDraft).toHaveBeenCalledTimes(1);
  });
  it("restores an older version by creating a new draft", async () => {
    const result = await scope(() =>
      restoreReportTemplateVersion(
        { templateId: id, expectedLatestVersionId: versionId, sourceVersionId: priorId },
        grant
      )
    );
    expect(result.versionNo).toBe(5);
    expect(mocks.audit).toHaveBeenCalledWith(
      id,
      "version-restored-as-draft",
      expect.objectContaining({ sourceVersionId: priorId })
    );
  });
  it("archives and disables schedules without deleting history; unarchive does not restart them", async () => {
    const command = { templateId: id, expectedUpdatedAt: template.updatedAt.toISOString(), archived: true };
    await scope(() => archiveReportTemplate(command, grant));
    expect(mocks.disableSchedules).toHaveBeenCalledWith(id);
    mocks.getTemplate.mockResolvedValue({ ...template, archived: true });
    await scope(() => archiveReportTemplate({ ...command, archived: false }, grant));
    expect(mocks.disableSchedules).toHaveBeenCalledTimes(1);
  });
  it("blocks archived edits and stale metadata updates", async () => {
    mocks.getTemplate.mockResolvedValue({ ...template, archived: true });
    await expect(scope(() => saveReportTemplateDraft(edit, grant))).rejects.toMatchObject({ code: "ARCHIVED" });
    await expect(
      scope(() =>
        archiveReportTemplate({ templateId: id, expectedUpdatedAt: "2026-11-23T00:00:00Z", archived: false }, grant)
      )
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
