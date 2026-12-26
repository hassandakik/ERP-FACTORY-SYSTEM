import type { LabelPrintRequest, PixelPrintFormat } from "./zebraPrint";
import { panelsText } from "@/i18n/catalog/panels";

export type LabelPrintJob = { format: PixelPrintFormat; render: () => string };
export type LabelPrintPayload = string | { nativeZpl: string };
export type DirectDeps = {
  validate: (printers: string[]) => Promise<void>;
  build: (job: LabelPrintJob) => Promise<LabelPrintPayload>;
  submitAll: (requests: LabelPrintRequest[]) => Promise<PromiseSettledResult<void>[]>;
  assertCurrent: () => void;
  printer: (job: LabelPrintJob) => string;
};
export type DirectResult = { sent: LabelPrintJob[]; pending: LabelPrintJob[]; uncertain: boolean; error?: string };
export type PreparedLabelBatch = { job: LabelPrintJob; printer: string; output: LabelPrintPayload }[];

export function directLabelFailure(
  jobs: LabelPrintJob[],
  error: unknown,
  sent: LabelPrintJob[] = [],
  started = new Set<LabelPrintJob>()
): DirectResult {
  return {
    sent,
    pending: jobs.filter((job) => !sent.includes(job)),
    uncertain: jobs.some((job) => started.has(job) && !sent.includes(job)),
    error: error instanceof Error ? error.message : panelsText("panels.qzTrayCouldNot"),
  };
}

/** Preparation is side-effect free with respect to physical printing. It
 * overlaps printer validation and both native PDF builds, but waits for all
 * of them to settle, including on failure. */
export async function prepareDirectLabelJobs(jobs: LabelPrintJob[], deps: DirectDeps): Promise<PreparedLabelBatch> {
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

/** Submit a fully prepared batch once. Only actual QZ acknowledgements count
 * as sent. Missing/rejected acknowledgements are never retried automatically. */
export async function submitPreparedLabelJobs(
  prepared: PreparedLabelBatch,
  deps: Pick<DirectDeps, "assertCurrent" | "submitAll">
): Promise<DirectResult> {
  const jobs = prepared.map((item) => item.job);
  const sent: LabelPrintJob[] = [];
  const started = new Set<LabelPrintJob>();
  try {
    deps.assertCurrent();
    const requests = prepared.map(({ job, printer, output }): LabelPrintRequest => {
      const beforeSend = () => {
        deps.assertCurrent();
        started.add(job);
      };
      if (typeof output === "string") return { format: job.format, printer, pdf: output, beforeSend };
      if (job.format !== "sticker") throw new Error("Only sticker labels may use native printing.");
      return { format: "sticker", printer, nativeZpl: output.nativeZpl, beforeSend };
    });
    const results = await deps.submitAll(requests);
    let firstError: unknown;
    for (const [index, item] of prepared.entries()) {
      const result = results[index];
      if (result?.status === "fulfilled") sent.push(item.job);
      else
        firstError ??=
          result?.status === "rejected"
            ? (result.reason ?? new Error(panelsText("panels.qzTrayCouldNot")))
            : new Error("QZ Tray did not acknowledge every label.");
    }
    return sent.length === jobs.length
      ? { sent, pending: [], uncertain: false }
      : directLabelFailure(jobs, firstError, sent, started);
  } catch (error) {
    return directLabelFailure(jobs, error, sent, started);
  }
}

/** Single-batch entry point retained for callers and regression tests. */
export async function executeDirectLabelJobs(jobs: LabelPrintJob[], deps: DirectDeps): Promise<DirectResult> {
  try {
    return await submitPreparedLabelJobs(await prepareDirectLabelJobs(jobs, deps), deps);
  } catch (error) {
    return directLabelFailure(jobs, error);
  }
}
