import { apiRequest } from "@/lib/queryClient";
import { ensureCsrfToken, _CAPACITOR_API_BASE } from "@/lib/queryClientGetAppDate";
import {
  captureCompanyMutationSnapshot,
  assertCompanyMutationSnapshot,
  addCompanyMutationHeaders,
  captureCompanyReadSnapshot,
  assertCompanyReadSnapshot,
} from "@/lib/companyCacheScope";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import {
  baselineComparisonSchema,
  BASELINE_METADATA_BYTES,
  type BaselineComparisonCommand,
  type BaselineComparisonResult,
} from "@shared/reportBuilder/baselineCommands";
import type { MappingCatalog, MappingAdapter } from "./mappingModel";
import type { ReportPreviewAdapter } from "./ReportPreviewPanel";
import type { ReportScheduleAdapter } from "./ReportSchedulePanel";
import type { ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
import type { ReportHistoryAdapter } from "./ReportHistoryPanel";
import type { buildEditorSave } from "./editorModel";
export interface TemplateSummary {
  id: string;
  name: string;
  archived: boolean;
  retentionDays: number;
  updatedAt: string;
}
export interface VersionSummary {
  id: string;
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
export function createReportBuilderApi(companyId: number) {
  const snapshot = captureCompanyReadSnapshot();
  if (snapshot.companyId !== companyId) throw Error("Company scope unavailable");
  const check = () => assertCompanyReadSnapshot(snapshot);
  async function call<T>(path: string, input: unknown): Promise<T> {
    check();
    const response = await apiRequest("POST", "/api/report-builder/" + path, { input });
    const result: unknown = await response.json();
    check();
    return result as T;
  }
  async function download(input: { runId: string }) {
    check();
    const response = await apiRequest("POST", "/api/report-builder/runs/download", { input });
    const sha256 = response.headers.get("X-Report-Sha256") ?? "";
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const filename = /filename="(report-\d{4}-\d{2}-\d{2}\.xlsx)"/.exec(disposition)?.[1] ?? "report.xlsx";
    if (!/^[a-f0-9]{64}$/.test(sha256)) throw Error("Report checksum unavailable");
    const blob = await response.blob();
    check();
    if (!blob.size || blob.size > REPORT_OUTPUT_LIMITS.bytes) throw Error("Report size invalid");
    return { blob, sha256, filename };
  }
  const mapping: MappingAdapter = {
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
  async function compareOriginal(input: BaselineComparisonCommand, file: File): Promise<BaselineComparisonResult> {
    check();
    if (!file.name.toLowerCase().endsWith(".xlsx") || !file.size || file.size > REPORT_OUTPUT_LIMITS.bytes)
      throw Error("Invalid original XLSX");
    const metadata = new TextEncoder().encode(JSON.stringify(baselineComparisonSchema.parse(input)));
    if (metadata.length > BASELINE_METADATA_BYTES) throw Error("Comparison metadata too large");
    const header = new Uint8Array(4);
    new DataView(header.buffer).setUint32(0, metadata.length);
    const path = "/api/report-builder/runs/compare-original";
    const mutation = captureCompanyMutationSnapshot("POST", path);
    if (!mutation) throw Error("Company mutation scope unavailable");
    const csrf = await ensureCsrfToken();
    check();
    assertCompanyMutationSnapshot(mutation);
    if (!csrf) throw Error("CSRF unavailable");
    const headers = new Headers({ "Content-Type": "application/octet-stream", "X-CSRF-Token": csrf });
    addCompanyMutationHeaders(headers, mutation);
    const response = await fetch(_CAPACITOR_API_BASE + path, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers,
      body: new Blob([header, metadata, file]),
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok) throw Error("Original comparison failed");
    const result = (await response.json()) as BaselineComparisonResult;
    check();
    assertCompanyMutationSnapshot(mutation);
    if (
      result.runId !== input.runId ||
      result.reportingDate !== input.reportingDate ||
      result.timezone !== input.timezone ||
      result.checks.length !== input.checks.length
    )
      throw Error("Comparison response mismatch");
    return result;
  }
  const preview: ReportPreviewAdapter = {
    generate: (input) => call("runs/generate", input),
    readPage: (input) => call("runs/preview", input),
    download,
    publish: (input) => call("templates/publish", input),
    compareOriginal,
  };
  const schedules: ReportScheduleAdapter = {
    list: (input) => call("schedules/list", input),
    create: (input) => call("schedules/create", input),
    update: (input) => call("schedules/update", input),
    setEnabled: (input) => call("schedules/enabled", input),
  };
  const delivery: ReportDeliveryUiAdapter = {
    listRecipients: (input) => call("recipients/list", input),
    createRecipient: (input) => call("recipients/create", input),
    setRecipientEnabled: (input) => call("recipients/enabled", input),
    listScheduleRecipients: (input) => call("recipients/schedule-list", input),
    setScheduleRecipients: (input) => call("recipients/schedule-save", input),
    queueManual: (input) => call("deliveries/queue", input),
    listDeliveries: (input) => call("deliveries/list", input),
    retry: (input) => call("deliveries/retry", input),
  };
  const history: ReportHistoryAdapter = {
    list: (input) => call("history/list", input),
    detail: (input) => call("history/detail", input),
    download,
  };
  return {
    mapping,
    preview,
    schedules,
    delivery,
    history,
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
    save: (input: ReturnType<typeof buildEditorSave>) => call<{ id: string }>("templates/save", input),
    archive: (template: TemplateSummary) =>
      call<TemplateSummary>("templates/archive", {
        templateId: template.id,
        expectedUpdatedAt: template.updatedAt,
        archived: !template.archived,
      }),
    importWorkbook: async (name: string, file: File) => {
      check();
      if (!file.name.toLowerCase().endsWith(".xlsx") || !file.size || file.size > REPORT_OUTPUT_LIMITS.bytes)
        throw Error("Invalid XLSX file");
      const url = "/api/report-builder/templates/import?" + new URLSearchParams({ name });
      const mutation = captureCompanyMutationSnapshot("POST", "/api/report-builder/templates/import");
      if (!mutation) throw Error("Company mutation scope unavailable");
      const csrf = await ensureCsrfToken();
      check();
      assertCompanyMutationSnapshot(mutation);
      if (!csrf) throw Error("CSRF unavailable");
      const headers = new Headers({ "Content-Type": "application/octet-stream", "X-CSRF-Token": csrf });
      addCompanyMutationHeaders(headers, mutation);
      const response = await fetch(_CAPACITOR_API_BASE + url, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers,
        body: file,
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok) throw Error("Workbook import failed");
      const result: unknown = await response.json();
      check();
      assertCompanyMutationSnapshot(mutation);
      return result as { template: TemplateSummary; version: VersionSummary; inspection: unknown };
    },
  };
}
