import { randomUUID } from "node:crypto";
import {
  generateReportSchema,
  REPORT_OUTPUT_LIMITS as L,
  type ReportGenerationResult,
  type ReportGenerationIssue,
} from "@shared/reportBuilder/generationCommands";
import { ReportSourceError } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError, type WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import { parseCommand, TemplateError } from "./templateAccess";
import { loadRunTemplate, recheckRunTemplate, type ReportRunGrant, type InternalGenerateCommand } from "./runAccess";
import { captureReportSnapshot } from "./reportSnapshot";
import { templateReadinessIssues } from "./templateValidation";
import { planReportWorksheets } from "./worksheetPlanner";
import {
  generatedStorageKey,
  renderReportArtifact,
  verifyArtifactBytes,
  XLSX_CONTENT_TYPE,
  type ReportPrivateStore,
} from "./generatedArtifact";
import { validateReportOutput } from "./reportQualityGate";
import type { QualityEvidence } from "@shared/reportBuilder/quality";
import { startReportRun, finishReportRun } from "./runRepository";
import { reportDateAt } from "./snapshotProvenance";
import { snapshotRequestCompanyIds } from "./reportRunScope";
import { renewScheduledClaim, type ScheduledClaim } from "./scheduledRunQueue";

type GenerationOptions = { signal?: AbortSignal };
type InternalGenerationResult = Omit<ReportGenerationResult, "mode"> & { mode: InternalGenerateCommand["mode"] };
type RenderedReport = Awaited<ReturnType<typeof renderReportArtifact>>;

/** One generation attempt: the loaded template, its run identity and shared callbacks. */
interface GenerationRun {
  command: InternalGenerateCommand;
  grant: ReportRunGrant;
  store: ReportPrivateStore;
  options: GenerationOptions;
  claim?: ScheduledClaim;
  original: Awaited<ReturnType<typeof loadRunTemplate>>;
  runId: string;
  companyIds: number[];
  heartbeat: () => Promise<void>;
}

/** Mutable outcome so a failure still records what was captured before it. */
interface GenerationOutcome {
  snapshot: ReportSnapshot | null;
  issues: ReportGenerationIssue[];
  state: ReportGenerationResult["state"];
  artifact: Parameters<typeof finishReportRun>[0]["artifact"];
  quality: QualityEvidence | null;
}

const MAX_ISSUES = 128;
const isDenied = (error: unknown) =>
  (error instanceof TemplateError || error instanceof ReportSourceError) && error.code === "FORBIDDEN";
const issue = (code: string, severity: "warning" | "error" = "error"): ReportGenerationIssue => ({ code, severity });
const hasErrorIssue = (issues: readonly ReportGenerationIssue[]) => issues.some((i) => i.severity === "error");
function safeIssue(error: unknown): ReportGenerationIssue {
  return issue(
    error instanceof TemplateError || error instanceof ReportSourceError || error instanceof WorksheetLayoutError
      ? error.code
      : "GENERATION_FAILED"
  );
}
export async function generateReport(
  input: unknown,
  grant: ReportRunGrant,
  store: ReportPrivateStore,
  options: GenerationOptions = {}
): Promise<ReportGenerationResult> {
  const command = parseCommand(generateReportSchema, input);
  return generateInternal(command, grant, store, options) as Promise<ReportGenerationResult>;
}
export async function generateClaimedReport(
  command: InternalGenerateCommand,
  claim: ScheduledClaim,
  grant: ReportRunGrant,
  store: ReportPrivateStore,
  options: GenerationOptions = {}
) {
  if (command.mode !== "scheduled") throw new TemplateError("INVALID_REQUEST", "Scheduled command required");
  return generateInternal(command, grant, store, options, claim);
}

function assertPrivateStore(store: ReportPrivateStore): void {
  if (!store || typeof store.get !== "function" || typeof store.putNew !== "function")
    throw new TemplateError("NOT_READY", "Private report storage unavailable");
}

/** A scheduled run resumes its claim; manual and preview runs record a new running row. */
async function beginGenerationRun(run: GenerationRun): Promise<void> {
  const { command, claim, original, runId, companyIds } = run;
  if (claim) {
    const row = await renewScheduledClaim(original.context, command, claim);
    if (
      row.snapshotMetadata.definitionSha256 !== original.definitionSha256 ||
      JSON.stringify(row.snapshotMetadata.companyIds) !== JSON.stringify(companyIds)
    )
      throw new TemplateError("FORBIDDEN", "Scheduled definition or scope changed");
    return;
  }
  if (command.mode === "scheduled") throw new TemplateError("INVALID_REQUEST", "Scheduled claim required");
  await startReportRun(
    original.context,
    { ...command, mode: command.mode },
    runId,
    original.definitionSha256,
    companyIds
  );
}

function readinessIssues(run: GenerationRun): ReportGenerationIssue[] {
  const readiness = templateReadinessIssues(run.original.definition);
  const issues: ReportGenerationIssue[] =
    readiness.length > MAX_ISSUES
      ? [issue("QUALITY_ISSUE_LIMIT")]
      : readiness.map((i) => ({ ...i, severity: "error" }));
  if (run.command.mode !== "preview" && typeof run.grant.validateGenerated !== "function")
    issues.push(issue("VALIDATION_GATE_UNAVAILABLE"));
  return issues;
}

async function loadPrivateLayout(run: GenerationRun): Promise<Parameters<typeof renderReportArtifact>[1]> {
  const { context, layout } = run.original;
  if (!layout) return undefined;
  if (layout.storageKey !== "reports/" + context.companyId + "/templates/" + layout.id + ".xlsx")
    throw new TemplateError("NOT_READY", "Unexpected layout storage key");
  const stored = await run.store.get({ companyId: context.companyId, key: layout.storageKey, maxBytes: L.bytes });
  return { bytes: verifyArtifactBytes(stored, layout), sha256: layout.sha256 };
}

function verdictIssue(i: ReportGenerationIssue): ReportGenerationIssue {
  if (!/^[A-Z0-9_]{1,80}$/.test(i.code) || !["warning", "error"].includes(i.severity))
    throw new TemplateError("NOT_READY", "Validation response invalid");
  return { code: i.code, severity: i.severity };
}

/** The server-owned validation gate; its issues join the internal quality issues. */
async function applyValidationVerdict(
  run: GenerationRun,
  outcome: GenerationOutcome,
  plan: WorksheetPlan,
  output: RenderedReport
): Promise<void> {
  const verdict = await run.grant.validateGenerated!({
    command: structuredClone(run.command),
    snapshot: outcome.snapshot,
    plan,
    bytes: Buffer.from(output.bytes),
    sha256: output.sha256,
  });
  if (!verdict || !Array.isArray(verdict.issues) || verdict.issues.length + outcome.issues.length > MAX_ISSUES)
    throw new TemplateError("NOT_READY", "Validation response invalid");
  outcome.issues.push(...verdict.issues.map(verdictIssue));
  if (verdict.ok !== true && !hasErrorIssue(outcome.issues)) outcome.issues.push(issue("VALIDATION_FAILED"));
}

function settleQuality(mode: InternalGenerateCommand["mode"], outcome: GenerationOutcome): void {
  if (outcome.quality)
    outcome.quality = {
      ...outcome.quality,
      warningCount: outcome.issues.filter((i) => i.severity === "warning").length,
    };
  if (mode === "scheduled" && outcome.quality?.warningCount) outcome.issues.push(issue("AUTOMATION_WARNINGS_BLOCKED"));
  if (mode === "preview") outcome.issues.push(issue("PREVIEW_NOT_APPROVED_FOR_DELIVERY", "warning"));
  if (hasErrorIssue(outcome.issues)) outcome.quality = null;
}

function artifactExpiry(run: GenerationRun): Date {
  return new Date(
    Date.now() +
      (run.command.mode === "preview" ? L.previewHours * 3600000 : run.original.template.retentionDays * 86400000)
  );
}

/** Stores the exact validated bytes, rechecking the template before and after the write. */
async function storeGeneratedArtifact(
  run: GenerationRun,
  outcome: GenerationOutcome,
  output: RenderedReport
): Promise<void> {
  const { command, grant, original, store } = run;
  const companyId = original.context.companyId;
  await run.heartbeat();
  await recheckRunTemplate(command, grant, original);
  const id = randomUUID(),
    storageKey = generatedStorageKey(companyId, run.runId, id);
  const expiresAt = artifactExpiry(run);
  await store.putNew({
    companyId,
    key: storageKey,
    bytes: Buffer.from(output.bytes),
    sha256: output.sha256,
    contentType: XLSX_CONTENT_TYPE,
  });
  await run.heartbeat();
  await recheckRunTemplate(command, grant, original);
  outcome.artifact = {
    companyId,
    id,
    kind: "generated",
    storageKey,
    filename: "report-" + command.reportingDate + ".xlsx",
    sizeBytes: output.bytes.length,
    sha256: output.sha256,
    createdBy: original.context.actorId,
    expiresAt,
  };
  outcome.state = command.mode !== "preview" ? "validated" : "blocked";
}

async function produceReport(run: GenerationRun, outcome: GenerationOutcome): Promise<void> {
  const { command, grant, options, original } = run;
  await run.heartbeat();
  outcome.issues = readinessIssues(run);
  if (outcome.issues.length) return;
  outcome.snapshot = original.request ? await captureReportSnapshot(original.request, grant, options) : null;
  await run.heartbeat();
  const plan = planReportWorksheets(original.definition, outcome.snapshot);
  const output = await renderReportArtifact(plan, await loadPrivateLayout(run));
  await run.heartbeat();
  const internal = validateReportOutput({
    definition: original.definition,
    snapshot: outcome.snapshot,
    plan,
    bytes: output.bytes,
    sha256: output.sha256,
    reportingDate: command.reportingDate,
    timezone: command.timezone,
  });
  outcome.issues = internal.issues;
  outcome.quality = internal.evidence;
  if (internal.ok && command.mode !== "preview") await applyValidationVerdict(run, outcome, plan, output);
  settleQuality(command.mode, outcome);
  if (outcome.quality && !hasErrorIssue(outcome.issues)) await storeGeneratedArtifact(run, outcome, output);
}

function runCompletion(run: GenerationRun, outcome: GenerationOutcome) {
  return {
    context: run.original.context,
    command: run.command,
    runId: run.runId,
    definitionSha256: run.original.definitionSha256,
    companyIds: run.companyIds,
    issues: outcome.issues,
    state: outcome.state,
    claim: run.claim,
  };
}

async function recordGenerationFailure(run: GenerationRun, outcome: GenerationOutcome, error: unknown): Promise<void> {
  outcome.artifact = undefined;
  outcome.quality = null;
  outcome.issues = [safeIssue(error)];
  outcome.state = "failed";
  if (isDenied(error)) {
    // Do not reveal any captured data or details after permission loss.
    await finishReportRun({ ...runCompletion(run, outcome), snapshot: null });
    throw error;
  }
}

function makeHeartbeat(
  original: GenerationRun["original"],
  command: InternalGenerateCommand,
  options: GenerationOptions,
  claim?: ScheduledClaim
): () => Promise<void> {
  return async () => {
    if (options.signal?.aborted) throw new ReportSourceError("CANCELLED", "Report generation cancelled");
    if (claim) await renewScheduledClaim(original.context, command, claim);
  };
}

async function generateInternal(
  command: InternalGenerateCommand,
  grant: ReportRunGrant,
  store: ReportPrivateStore,
  options: GenerationOptions,
  claim?: ScheduledClaim
): Promise<InternalGenerationResult> {
  assertPrivateStore(store);
  const original = await loadRunTemplate(command, grant);
  if (command.reportingDate > reportDateAt(new Date().toISOString(), command.timezone))
    throw new TemplateError("INVALID_REQUEST", "Future reporting date");
  const run: GenerationRun = {
    command,
    grant,
    store,
    options,
    claim,
    original,
    companyIds: snapshotRequestCompanyIds(original.request),
    runId: claim?.runId ?? randomUUID(),
    heartbeat: makeHeartbeat(original, command, options, claim),
  };
  await beginGenerationRun(run);
  const outcome: GenerationOutcome = {
    snapshot: null,
    issues: [],
    state: "blocked",
    artifact: undefined,
    quality: null,
  };
  try {
    await produceReport(run, outcome);
  } catch (error) {
    await recordGenerationFailure(run, outcome, error);
  }
  const { artifact, quality } = outcome;
  await finishReportRun({
    ...runCompletion(run, outcome),
    snapshot: outcome.snapshot,
    artifact,
    quality: artifact ? quality : null,
  });
  return {
    runId: run.runId,
    templateId: command.templateId,
    versionId: command.versionId,
    mode: command.mode,
    state: outcome.state,
    previewReady: command.mode === "preview" && !!artifact,
    artifactSha256: artifact?.sha256 ?? null,
    reportingDate: command.reportingDate,
    timezone: command.timezone,
    issues: outcome.issues,
    quality: artifact ? quality : null,
  };
}
