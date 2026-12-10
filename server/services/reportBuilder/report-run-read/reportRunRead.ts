import {
  reportPreviewPageSchema,
  reportRunReadSchema,
  REPORT_OUTPUT_LIMITS as L,
} from "@shared/reportBuilder/generationCommands";
import { parseCommand, TemplateError } from "../templateAccess";
import { loadReadableRun, type ReportRunGrant } from "../automation-grant/runAccess";
import {
  generatedStorageKey,
  verifyArtifactBytes,
  XLSX_CONTENT_TYPE,
  type ReportPrivateStore,
} from "../automation-grant/generatedArtifact";
import { readGeneratedPreview } from "./reportPreviewReader";
async function readAuthorizedBytes(runId: string, grant: ReportRunGrant, store: ReportPrivateStore, download: boolean) {
  const first = await loadReadableRun(runId, grant, download);
  const { artifact, context } = first;
  if (artifact.storageKey !== generatedStorageKey(context.companyId, runId, artifact.id))
    throw new TemplateError("NOT_READY", "Invalid report storage key");
  const bytes = verifyArtifactBytes(
    await store.get({ companyId: context.companyId, key: artifact.storageKey, maxBytes: L.bytes }),
    artifact
  );
  const fresh = await loadReadableRun(runId, grant, download);
  if (
    fresh.context.companyId !== context.companyId ||
    fresh.context.actorId !== context.actorId ||
    fresh.artifact.id !== artifact.id ||
    fresh.artifact.sha256 !== artifact.sha256 ||
    fresh.artifact.storageKey !== artifact.storageKey
  )
    throw new TemplateError("FORBIDDEN", "Report artifact scope changed");
  return { artifact, bytes };
}
export async function readReportPreviewPage(input: unknown, grant: ReportRunGrant, store: ReportPrivateStore) {
  const command = parseCommand(reportPreviewPageSchema, input);
  const { bytes } = await readAuthorizedBytes(command.runId, grant, store, false);
  return readGeneratedPreview(bytes, command);
}
export async function downloadGeneratedReport(input: unknown, grant: ReportRunGrant, store: ReportPrivateStore) {
  const command = parseCommand(reportRunReadSchema, input);
  const { artifact, bytes } = await readAuthorizedBytes(command.runId, grant, store, true);
  return {
    bytes,
    sha256: artifact.sha256,
    filename: artifact.filename,
    contentType: XLSX_CONTENT_TYPE,
    cacheControl: "private, no-store",
  };
}
