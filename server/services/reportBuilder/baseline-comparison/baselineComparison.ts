import { baselineComparisonSchema } from "@shared/reportBuilder/baselineCommands";
import type { ReportPrivateStore } from "../automation-grant/generatedArtifact";
import { loadReadableRun, type ReportRunGrant } from "../automation-grant/runAccess";
import { downloadGeneratedReport } from "../report-run-read/reportRunRead";
import { TemplateError, parseCommand } from "../templateAccess";
import { compareBaselineWorkbooks } from "./baselineMath";
/** Compare an explicit original baseline against the authorized immutable
 * artifact, never run original formulas or attach/upload original contents.
 */
export async function compareOriginalReport(
  input: unknown,
  original: Buffer,
  grant: ReportRunGrant,
  store: ReportPrivateStore
) {
  const command = parseCommand(baselineComparisonSchema, input);
  const loaded = await loadReadableRun(command.runId, grant, true);
  if (loaded.run.snapshotMetadata.reportingDate !== command.reportingDate || loaded.run.timezone !== command.timezone)
    throw new TemplateError("CONFLICT", "Baseline date or timezone differs from run");
  const file = await downloadGeneratedReport({ runId: command.runId }, grant, store);
  const result = compareBaselineWorkbooks(command, original, file.bytes);
  const fresh = await loadReadableRun(command.runId, grant, true);
  if (
    fresh.artifact.sha256 !== result.artifactSha256 ||
    fresh.context.actorId !== loaded.context.actorId ||
    fresh.context.companyId !== loaded.context.companyId
  )
    throw new TemplateError("FORBIDDEN", "Comparison scope changed");
  return result;
}
