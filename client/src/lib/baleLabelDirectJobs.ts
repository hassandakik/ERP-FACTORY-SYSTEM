import type { LabelRender } from "./labelHtml";
import { SafeAgentRejection } from "./hmdPrintAgentClient";
import { panelsText } from "@/i18n/catalog/panels";
import type { LabelPrintRequest, PixelPrintFormat } from "./zebraPrint";

export type LabelPrintJob = { format: PixelPrintFormat; render: LabelRender };
export type LabelPrintPayload = string | { nativeZpl: string };
export type DirectDeps<Output = LabelPrintPayload, Request = LabelPrintRequest> = {
  validate: (printers: string[]) => Promise<void>;
  build: (job: LabelPrintJob) => Promise<Output>;
  submitAll: (requests: Request[]) => Promise<PromiseSettledResult<void>[]>;
  assertCurrent: () => void;
  printer: (job: LabelPrintJob) => string;
};
export type DirectResult = {
  sent: LabelPrintJob[];
  pending: LabelPrintJob[];
  uncertain: boolean;
  uncertainJobs: LabelPrintJob[];
  error?: string;
};
type PreparedLabel<Output> = { job: LabelPrintJob; printer: string; output: Output };
export type PreparedLabelBatch<Output = LabelPrintPayload> = PreparedLabel<Output>[];

export function directLabelFailure(
  jobs: LabelPrintJob[],
  error: unknown,
  sent: LabelPrintJob[] = [],
  started = new Set<LabelPrintJob>()
): DirectResult {
  const uncertainJobs = jobs.filter((job) => started.has(job) && !sent.includes(job));
  return {
    sent,
    pending: jobs.filter((job) => !sent.includes(job)),
    uncertain: uncertainJobs.length > 0,
    uncertainJobs,
    error: error instanceof Error ? error.message : panelsText("panels.qzTrayCouldNot"),
  };
}

/** Preparation is side-effect free with respect to physical printing. It
 * overlaps printer validation and both native PDF builds, but waits for all
 * of them to settle, including on failure. */
export async function prepareDirectLabelJobs<Output>(
  jobs: LabelPrintJob[],
  deps: Omit<DirectDeps<Output>, "submitAll">
): Promise<PreparedLabelBatch<Output>> {
  deps.assertCurrent();
  const assigned = jobs.map((job) => ({ job, printer: deps.printer(job) }));
  if (assigned.some((item) => !item.printer)) throw new Error("Choose both printers in Print Settings.");
  if (new Set(assigned.map((item) => item.printer)).size !== assigned.length)
    throw new Error("Choose different paper and sticker printers.");
  const validation = (async () => deps.validate(assigned.map((item) => item.printer)))();
  const building = Promise.allSettled(
    assigned.map(async (item) => {
      deps.assertCurrent();
      return { ...item, output: await deps.build(item.job) };
    })
  );
  const [validated, built] = await Promise.all([Promise.allSettled([validation]), building]);
  if (validated[0].status === "rejected") throw validated[0].reason;
  const prepared = built.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
  deps.assertCurrent();
  return prepared;
}

function qzRequest(
  { job, printer, output }: PreparedLabel<LabelPrintPayload>,
  beforeSend: () => void
): LabelPrintRequest {
  if (typeof output === "string") return { format: job.format, printer, pdf: output, beforeSend };
  if (job.format !== "sticker") throw new Error("Only sticker labels may use native printing.");
  return { format: "sticker", printer, nativeZpl: output.nativeZpl, beforeSend };
}

/** Submit a fully prepared batch once. Only actual printer acknowledgements
 * count as sent. Missing/rejected acknowledgements are never retried. */
export async function submitLabelBatch<Output, Request>(
  prepared: PreparedLabelBatch<Output>,
  deps: Pick<DirectDeps<Output, Request>, "assertCurrent" | "submitAll">,
  toRequest: (label: PreparedLabel<Output>, beforeSend: () => void) => Request
): Promise<DirectResult> {
  const jobs = prepared.map((item) => item.job);
  const sent: LabelPrintJob[] = [];
  const started = new Set<LabelPrintJob>();
  try {
    deps.assertCurrent();
    const requests = prepared.map((label) =>
      toRequest(label, () => {
        deps.assertCurrent();
        started.add(label.job);
      })
    );
    const results = await deps.submitAll(requests);
    let firstError: unknown;
    for (const [index, item] of prepared.entries()) {
      const result = results[index];
      if (result?.status === "fulfilled") {
        sent.push(item.job);
        continue;
      }
      const reason: unknown = result ? result.reason : new Error("QZ Tray did not acknowledge every label.");
      // The agent confirmed that nothing reached the printer, so a normal reprint is safe.
      if (reason instanceof SafeAgentRejection) started.delete(item.job);
      firstError ??= reason ?? new Error(panelsText("panels.qzTrayCouldNot"));
    }
    return sent.length === jobs.length
      ? { sent, pending: [], uncertain: false, uncertainJobs: [] }
      : directLabelFailure(jobs, firstError, sent, started);
  } catch (error) {
    return directLabelFailure(jobs, error, sent, started);
  }
}

export function submitPreparedLabelJobs(
  prepared: PreparedLabelBatch,
  deps: Pick<DirectDeps, "assertCurrent" | "submitAll">
): Promise<DirectResult> {
  return submitLabelBatch(prepared, deps, qzRequest);
}

/** Single-batch entry point retained for callers and regression tests. */
export async function executeDirectLabelJobs(jobs: LabelPrintJob[], deps: DirectDeps): Promise<DirectResult> {
  try {
    return await submitPreparedLabelJobs(await prepareDirectLabelJobs(jobs, deps), deps);
  } catch (error) {
    return directLabelFailure(jobs, error);
  }
}
