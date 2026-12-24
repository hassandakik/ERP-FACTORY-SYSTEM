import { ToastAction } from "@/components/ui/toast";
import { toast as defaultToast } from "@/hooks/use-toast";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { ensureLabelDesignSlotsForPrint } from "./labelHtmlHelpers";
import { writeBaleLabelPair, writeBaleLabelWindow } from "./baleLabelPrintWindow";
import {
  getAssignedPrinter,
  isAutomaticPrinterMode,
  isHmdAgentMode,
  printLabelPdfs,
  type LabelPdfPrintRequest,
  validateDualPrinters,
  type PixelPrintFormat,
} from "./zebraPrint";

import { getAgentPair, validateAgentPrinters, submitAgentJob, SafeAgentRejection } from "./hmdPrintAgentClient";

export type LabelPrintJob = { format: PixelPrintFormat; render: () => string };
type PrintWindows = { a4: Window | null; sticker: Window | null };
type Toast = typeof defaultToast;
type PrintOptions = { toast?: Toast; preOpened?: PrintWindows | null };
type DirectDeps<T> = {
  validate: (printers: string[]) => Promise<void>;
  build: (job: LabelPrintJob) => Promise<T>;
  submitAll: (requests: (Omit<LabelPdfPrintRequest, "pdf"> & { pdf: T; beforeSend: () => void })[]) => Promise<PromiseSettledResult<void>[]>;
  assertCurrent: () => void;
  printer: (job: LabelPrintJob) => string;
};
export type DirectResult = { sent: LabelPrintJob[]; pending: LabelPrintJob[]; uncertain: boolean; error?: string };

/** Validate printers and prepare the two PDFs concurrently. No submission
 * occurs until all builds succeed; acknowledgements and fallback are per job. */
export async function executeDirectLabelJobs<T>(jobs: LabelPrintJob[], deps: DirectDeps<T>): Promise<DirectResult> {
  const sent: LabelPrintJob[] = [];
  const started = new Set<LabelPrintJob>();
  const failure = (error: unknown): DirectResult => ({
    sent,
    pending: jobs.filter(job => !sent.includes(job)),
    uncertain: jobs.some(job => started.has(job) && !sent.includes(job)),
    error: error instanceof Error ? error.message : "QZ Tray could not print.",
  });
  try {
    deps.assertCurrent();
    const assigned = jobs.map(job => ({ job, printer: deps.printer(job) }));
    if (assigned.some(item => !item.printer)) throw new Error("Choose both printers in Print Settings.");
    if (new Set(assigned.map(item => item.printer)).size !== assigned.length)
      throw new Error("Choose different paper and sticker printers.");

    // Wait for every preparation to settle (even on error), so a failed
    // operation can't leave a background renderer running into the next bale.
    const validation = (async () => deps.validate(assigned.map(item => item.printer)))();
    const building = Promise.allSettled(assigned.map(async item => {
      deps.assertCurrent();
      return { ...item, pdf: await deps.build(item.job) };
    }));
    const [validated, built] = await Promise.all([Promise.allSettled([validation]), building]);
    if (validated[0].status === "rejected") throw validated[0].reason;
    const prepared = built.map(result => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
    deps.assertCurrent();
    const results = await deps.submitAll(prepared.map(({ job, printer, pdf }) => ({
      format: job.format, printer, pdf,
      beforeSend: () => {
        deps.assertCurrent();
        started.add(job);
      },
    })));
    let firstError: unknown;
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled") sent.push(prepared[index].job);
      else {
        if (result.reason instanceof SafeAgentRejection) started.delete(prepared[index].job);
        firstError ??= result.reason ?? new Error("Automatic printing failed.");
      }
    }
    return results.some(result => result.status === "rejected")
      ? failure(firstError) : { sent, pending: [], uncertain: false };
  } catch (error) {
    return failure(error);
  }
}

function closePreOpened(preOpened?: PrintWindows | null): void {
  for (const win of [preOpened?.a4, preOpened?.sticker]) if (win && !win.closed) win.close();
}

function openBrowserJobs(
  jobs: LabelPrintJob[],
  notify: Toast,
  preOpened?: PrintWindows | null,
  manual = false
): LabelPrintJob[] {
  const failed: LabelPrintJob[] = [];
  const onError = (message: string) =>
    notify({ title: "Label printing failed", description: message, variant: "destructive" });
  const paper = jobs.find((job) => job.format !== "sticker");
  const sticker = jobs.find((job) => job.format === "sticker");
  const open = (job: LabelPrintJob) => {
    const previous = job === paper ? preOpened?.a4 : job === sticker ? preOpened?.sticker : null;
    return previous && !previous.closed ? previous : window.open("", "_blank");
  };
  if (!paper && preOpened?.a4 && !preOpened.a4.closed) preOpened.a4.close();
  if (!sticker && preOpened?.sticker && !preOpened.sticker.closed) preOpened.sticker.close();
  if (paper && sticker) {
    const w1 = open(paper),
      w2 = open(sticker);
    const pendingWindow = w1 ?? w2;
    if (!manual) {
      if (!writeBaleLabelPair(w1, w2, paper.render, sticker.render, onError)) failed.push(paper, sticker);
    } else if (pendingWindow) {
      // Uncertain printer acknowledgment: show both pending jobs for human
      // inspection, but never auto-print a possible duplicate.
      const first = w1 ? paper : sticker,
        second = w1 ? sticker : paper;
      writeBaleLabelWindow(pendingWindow, first.render, onError, {
        autoPrint: false,
        current: {
          label: first.format === "sticker" ? "Print separate sticker" : "Print paper label",
          render: first.render,
        },
        alternate: {
          label: second.format === "sticker" ? "Print separate sticker" : "Print paper label",
          render: second.render,
        },
      });
      if (w1 && w2 && w1 !== w2) writeBaleLabelWindow(w2, sticker.render, onError, { autoPrint: false });
    } else failed.push(paper, sticker);
  }
  for (const job of jobs) {
    if (paper && sticker && (job === paper || job === sticker)) continue;
    const win = open(job);
    if (win) writeBaleLabelWindow(win, job.render, onError, { autoPrint: !manual });
    else failed.push(job);
  }
  return failed;
}

let workstationQueue: Promise<void> = Promise.resolve();

/** Successful direct printing creates no windows. Browser mode opens immediately;
 * direct failures open only unsent jobs, with a manual retry if popups are blocked. */
export function routeBaleLabelJobs(jobs: LabelPrintJob[], options: PrintOptions = {}): void {
  const notify = options.toast ?? defaultToast;
  const scope = labelBannerCompanyScope();
  const assertCurrent = () => {
    if (scope.transitioning || scope !== labelBannerCompanyScope())
      throw new Error("Company changed. Reopen the labels to print.");
  };
  const fallback = (pending: LabelPrintJob[], preOpened?: PrintWindows | null, manual = false) => {
    try {
      assertCurrent();
    } catch {
      closePreOpened(preOpened);
      return;
    }
    const blocked = openBrowserJobs(pending, notify, preOpened, manual);
    if (blocked.length) {
      notify({
        title: "Print popups blocked",
        description: "Click below to open the remaining labels. No stock or scan assignment will be recreated.",
        variant: "destructive",
        duration: 60000,
        action: (
          <ToastAction altText="Open remaining print windows" onClick={() => fallback(blocked, null, manual)}>
            Open print fallback
          </ToastAction>
        ),
      });
    }
  };
  if (!jobs.length) {
    closePreOpened(options.preOpened);
    return;
  }
  if (!isAutomaticPrinterMode()) {
    fallback(jobs, options.preOpened);
    return;
  }
  closePreOpened(options.preOpened);
  // Snapshot the workstation mapping at click time, rather than silently
  // changing destinations if settings are edited while the job is queued.
  const agent = isHmdAgentMode();
  const pair = agent ? getAgentPair() : null;
  const paperPrinter = agent ? pair?.paper ?? "" : getAssignedPrinter("paper");
  const stickerPrinter = agent ? pair?.sticker ?? "" : getAssignedPrinter("sticker");
  const run = async () => {
    let branding: Promise<void> | undefined;
    const prepare = async () => {
      const [, renderer] = await Promise.all([
        branding ??= ensureLabelDesignSlotsForPrint(),
        import("./baleLabelPdf"),
      ]);
      assertCurrent();
      return renderer;
    };
    const printer = (job: LabelPrintJob) => job.format === "sticker" ? stickerPrinter : paperPrinter;
    const result = agent ? await executeDirectLabelJobs<string[]>(jobs, {
      assertCurrent, printer,
      validate: names => validateAgentPrinters(pair, names),
      build: async job => (await prepare()).buildBaleLabelRasterPages(job.render(), job.format, assertCurrent),
      submitAll: requests => Promise.allSettled(requests.map(({ printer, format, pdf: pages, beforeSend }) =>
        submitAgentJob(pair, printer, format, pages, beforeSend))),
    }) : await executeDirectLabelJobs<string>(jobs, {
      assertCurrent, printer,
      validate: names => validateDualPrinters(names, true),
      build: async job => (await prepare()).buildBaleLabelPdf(job.render(), job.format, assertCurrent),
      submitAll: printLabelPdfs,
    });
    try {
      assertCurrent();
    } catch {
      return;
    }
    if (result.pending.length === 0) {
      notify({ title: "Labels sent to assigned printers", description: "Check the printer queues for completion." });
      return;
    }
    notify({
      title: (agent ? "HMD Print Agent" : "QZ Tray") + " unavailable — browser fallback",
      description:
        (result.error ?? "") +
        (result.uncertain
          ? " Check the printer queue before printing again."
          : result.sent.length
            ? " Already submitted labels are excluded."
            : ""),
      variant: "destructive",
    });
    fallback(result.pending, null, result.uncertain);
  };
  workstationQueue = workstationQueue.then(run, run).catch((error) => {
    try {
      assertCurrent();
    } catch {
      return;
    }
    notify({
      title: "Label printing failed",
      description: error instanceof Error ? error.message : "Retry printing.",
      variant: "destructive",
    });
  });
}
