import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { MappingCatalog, MappingAdapter } from "./mappingModel";
import type { ReportPreviewAdapter } from "./ReportPreviewPanel";
import type { ReportScheduleAdapter } from "./ReportSchedulePanel";
import type { ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
import type { ReportHistoryAdapter } from "./ReportHistoryPanel";
import type { buildEditorSave } from "./editorModel";
import {
  createOriginalComparer,
  createReportDownloader,
  createScopedReportBuilderCall,
  isAcceptableXlsxUpload,
  sendBinaryMutation,
  type ReportBuilderCall,
  type ScopeCheck,
} from "./reportBuilderTransport";
import { reportBuilderText } from "@/i18n/catalog/report-builder";
export interface TemplateSummary {
  id: string;
  name: string;
  archived: boolean;
  retentionDays: number;
  updatedAt: string;
}
export interface VersionSummary {
  id: string;
  templateId: string;
  versionNo: number;
  state: string;
}
export interface OpenTemplate {
  template: TemplateSummary;
  version: VersionSummary;
  definition: TemplateDefinition;
  sourceArtifactId: string | null;
  readinessIssues: { code: string }[];
}
function createMappingAdapter(call: ReportBuilderCall): MappingAdapter {
  return {
    searchAccounts: (input) => call("accounts/search", input),
    listGroups: (cursor) => call("groups/list", { after: cursor ?? undefined }),
    readGroup: async (id) => {
      const result = await call<{
        group: { archived: boolean };
        members: Awaited<ReturnType<NonNullable<MappingAdapter["readGroup"]>>>["members"];
      }>("groups/read", { groupId: id });
      return { members: result.members, archived: result.group.archived };
    },
    createGroup: async (input) => {
      const result = await call<{ group: { id: string } }>("groups/create", input);
      return { id: result.group.id };
    },
  };
}
function createScheduleAdapter(call: ReportBuilderCall): ReportScheduleAdapter {
  return {
    list: (input) => call("schedules/list", input),
    create: (input) => call("schedules/create", input),
    update: (input) => call("schedules/update", input),
    setEnabled: (input) => call("schedules/enabled", input),
  };
}
function createDeliveryAdapter(call: ReportBuilderCall): ReportDeliveryUiAdapter {
  return {
    listRecipients: (input) => call("recipients/list", input),
    createRecipient: (input) => call("recipients/create", input),
    setRecipientEnabled: (input) => call("recipients/enabled", input),
    listScheduleRecipients: (input) => call("recipients/schedule-list", input),
    setScheduleRecipients: (input) => call("recipients/schedule-save", input),
    queueManual: (input) => call("deliveries/queue", input),
    listDeliveries: (input) => call("deliveries/list", input),
    retry: (input) => call("deliveries/retry", input),
  };
}
function createWorkbookImporter(check: ScopeCheck) {
  return async (name: string, file: File) => {
    check();
    if (!isAcceptableXlsxUpload(file)) throw Error(reportBuilderText("report-builder.invalidXlsxFile"));
    const result = await sendBinaryMutation({
      check,
      scopePath: "/api/report-builder/templates/import",
      url: "/api/report-builder/templates/import?" + new URLSearchParams({ name }),
      body: file,
      failure: reportBuilderText("report-builder.workbookImportFailed"),
    });
    return result as { template: TemplateSummary; version: VersionSummary; inspection: unknown };
  };
}
function createTemplateCalls(call: ReportBuilderCall, check: ScopeCheck) {
  return {
    catalog: () => call<MappingCatalog & { validatedOutputEnabled?: boolean }>("catalog", {}),
    list: (archived: boolean, after?: string) =>
      call<{ items: TemplateSummary[]; next: string | null }>("templates/list", { archived, after, limit: 50 }),
    create: (name: string) =>
      call<{ template: TemplateSummary; version: VersionSummary }>("templates/create", { name }),
    versions: (templateId: string, beforeVersion?: number) =>
      call<{ items: VersionSummary[]; next: number | null }>("templates/versions", {
        templateId,
        beforeVersion,
        limit: 50,
      }),
    read: (templateId: string, versionId: string) => call<OpenTemplate>("templates/read", { templateId, versionId }),
    save: (input: ReturnType<typeof buildEditorSave>) => call<VersionSummary>("templates/save", input),
    archive: (template: TemplateSummary) =>
      call<TemplateSummary>("templates/archive", {
        templateId: template.id,
        expectedUpdatedAt: template.updatedAt,
        archived: !template.archived,
      }),
    importWorkbook: createWorkbookImporter(check),
  };
}
export function createReportBuilderApi(companyId: number) {
  const { check, call } = createScopedReportBuilderCall(companyId);
  const download = createReportDownloader(check);
  const preview: ReportPreviewAdapter = {
    generate: (input) => call("runs/generate", input),
    readPage: (input) => call("runs/preview", input),
    download,
    publish: (input) => call("templates/publish", input),
    compareOriginal: createOriginalComparer(check),
  };
  const history: ReportHistoryAdapter = {
    list: (input) => call("history/list", input),
    detail: (input) => call("history/detail", input),
    download,
  };
  return {
    mapping: createMappingAdapter(call),
    preview,
    schedules: createScheduleAdapter(call),
    delivery: createDeliveryAdapter(call),
    history,
    ...createTemplateCalls(call, check),
  };
}
