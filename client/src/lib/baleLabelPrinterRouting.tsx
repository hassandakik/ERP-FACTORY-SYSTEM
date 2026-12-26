import { ToastAction } from "@/components/ui/toast";
import { toast as defaultToast } from "@/hooks/use-toast";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { ensureLabelDesignSlotsForPrint } from "./labelHtmlHelpers";
import { writeBaleLabelPair, writeBaleLabelWindow } from "./baleLabelPrintWindow";
import { getAssignedPrinter, isDualPrinterMode, printLabelRequests, validateDualPrinters } from "./zebraPrint";

import { createOrderedLabelPrintQueue } from "./baleLabelPrintQueue";
import { getHybridA4Printer, getNativeStickerPrinter } from "./baleLabelFastPrintSettings";
import {
  directLabelFailure,
  prepareDirectLabelJobs,
  submitPreparedLabelJobs,
  type DirectDeps,
  type LabelPrintJob,
  type PreparedLabelBatch,
} from "./baleLabelDirectJobs";
import { panelsText, PanelsMessage } from "@/i18n/catalog/panels";
export { executeDirectLabelJobs } from "./baleLabelDirectJobs";
export type { DirectResult, LabelPrintJob } from "./baleLabelDirectJobs";

type PrintWindows = { a4: Window | null; sticker: Window | null };
type Toast = typeof defaultToast;
type PrintOptions = { toast?: Toast; preOpened?: PrintWindows | null };
function closePreOpened(preOpened?: PrintWindows | null): void {
  for (const win of [preOpened?.a4, preOpened?.sticker]) if (win && !win.closed) win.close();
}

const printButtonText = (job: LabelPrintJob) =>
  job.format === "sticker" ? panelsText("panels.printSeparateSticker") : panelsText("panels.printPaperLabel");

/** Shows a paper label and its sticker together. False when the browser blocked the windows. */
function openLabelPair(
  paper: LabelPrintJob,
  sticker: LabelPrintJob,
  [w1, w2]: [Window | null, Window | null],
  onError: (message: string) => void,
  manual: boolean
): boolean {
  if (!manual) return writeBaleLabelPair(w1, w2, paper.render, sticker.render, onError);
  const pendingWindow = w1 ?? w2;
  if (!pendingWindow) return false;
  // Uncertain printer acknowledgment: show both pending jobs for human
  // inspection, but never auto-print a possible duplicate.
  const [first, second] = w1 ? [paper, sticker] : [sticker, paper];
  writeBaleLabelWindow(pendingWindow, first.render, onError, {
    autoPrint: false,
    current: { label: printButtonText(first), render: first.render },
    alternate: { label: printButtonText(second), render: second.render },
  });
  if (w1 && w2 && w1 !== w2) writeBaleLabelWindow(w2, sticker.render, onError, { autoPrint: false });
  return true;
}

function openBrowserJobs(
  jobs: LabelPrintJob[],
  notify: Toast,
  preOpened?: PrintWindows | null,
  manual = false
): LabelPrintJob[] {
  const failed: LabelPrintJob[] = [];
  const onError = (message: string) =>
    notify({ title: panelsText("panels.labelPrintingFailed"), description: message, variant: "destructive" });
  const paper = jobs.find((job) => job.format !== "sticker");
  const sticker = jobs.find((job) => job.format === "sticker");
  const open = (job: LabelPrintJob) => {
    const previous = job === paper ? preOpened?.a4 : job === sticker ? preOpened?.sticker : null;
    return previous && !previous.closed ? previous : window.open("", "_blank");
  };
  if (!paper && preOpened?.a4 && !preOpened.a4.closed) preOpened.a4.close();
  if (!sticker && preOpened?.sticker && !preOpened.sticker.closed) preOpened.sticker.close();
  if (paper && sticker && !openLabelPair(paper, sticker, [open(paper), open(sticker)], onError, manual))
    failed.push(paper, sticker);
  for (const job of jobs) {
    if (paper && sticker && (job === paper || job === sticker)) continue;
    const win = open(job);
    if (win) writeBaleLabelWindow(win, job.render, onError, { autoPrint: !manual });
    else failed.push(job);
  }
  return failed;
}

type BlockedBatch = { jobs: LabelPrintJob[]; manual: boolean };
type Scope = ReturnType<typeof labelBannerCompanyScope>;
let blockedFallbacks: { scope: Scope; batches: BlockedBatch[] } | undefined;

function pendingFallbacks(scope: Scope) {
  if (blockedFallbacks?.scope !== scope) blockedFallbacks = { scope, batches: [] };
  return blockedFallbacks;
}

/** Toasts have a one-notice limit. Keep blocked batches independently of the
 * notification so faster subsequent jobs cannot replace their retry action.
 * Each click opens just the next batch, and never reopens a completed one. */
function showBlockedFallbacks(scope: Scope, notify: Toast): void {
  if (scope !== labelBannerCompanyScope() || scope.transitioning) return;
  const state = pendingFallbacks(scope);
  if (!state.batches.length) return;
  notify({
    title: panelsText("panels.printPopupsBlocked"),
    description: panelsText("panels.countBatchEsWaitingFor", { count: state.batches.length }),
    variant: "destructive",
    duration: 60000,
    action: (
      <ToastAction
        altText={panelsText("panels.openRemainingPrintWindows")}
        onClick={() => {
          if (scope !== labelBannerCompanyScope() || scope.transitioning || state !== blockedFallbacks) return;
          const batch = state.batches.shift();
          if (!batch) return;
          const blocked = openBrowserJobs(batch.jobs, notify, null, batch.manual);
          if (blocked.length) state.batches.unshift({ jobs: blocked, manual: batch.manual });
          showBlockedFallbacks(scope, notify);
        }}
      >
        <PanelsMessage k="panels.openPrintFallback" />
      </ToastAction>
    ),
  });
}

const workstationQueue = createOrderedLabelPrintQueue<PreparedLabelBatch>();

function readWorkstation() {
  const paperPrinter = getAssignedPrinter("paper"),
    stickerPrinter = getAssignedPrinter("sticker");
  return {
    paperPrinter,
    stickerPrinter,
    nativeSticker: Boolean(stickerPrinter && getNativeStickerPrinter() === stickerPrinter),
    hybridA4: Boolean(paperPrinter && getHybridA4Printer() === paperPrinter),
  };
}

type Workstation = ReturnType<typeof readWorkstation>;

const sameWorkstation = (before: Workstation, now: Workstation) =>
  before.paperPrinter === now.paperPrinter &&
  before.stickerPrinter === now.stickerPrinter &&
  before.nativeSticker === now.nativeSticker &&
  before.hybridA4 === now.hybridA4;

/** Successful direct printing creates no windows. Browser mode opens immediately;
 * direct failures open only unsent jobs, with a manual retry if popups are blocked. */
export function routeBaleLabelJobs(jobs: LabelPrintJob[], options: PrintOptions = {}): void {
  const notify = options.toast ?? defaultToast;
  const scope = labelBannerCompanyScope();
  pendingFallbacks(scope);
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
    if (blocked.length) pendingFallbacks(scope).batches.push({ jobs: blocked, manual });
    showBlockedFallbacks(scope, notify);
  };
  if (!jobs.length) {
    closePreOpened(options.preOpened);
    return;
  }
  if (!isDualPrinterMode()) {
    fallback(jobs, options.preOpened);
    return;
  }
  closePreOpened(options.preOpened);
  // Snapshot the workstation mapping at click time, rather than silently
  // changing destinations if settings are edited while the job is queued.
  const workstation = readWorkstation();
  const { paperPrinter, stickerPrinter, nativeSticker, hybridA4 } = workstation;
  const assertDirectCurrent = () => {
    assertCurrent();
    if (!isDualPrinterMode() || !sameWorkstation(workstation, readWorkstation()))
      throw new Error("Print workstation settings changed. Use the manual print fallback.");
  };
  let branding: Promise<void> | undefined;
  const deps: DirectDeps = {
    assertCurrent: assertDirectCurrent,
    printer: (job) => (job.format === "sticker" ? stickerPrinter : paperPrinter),
    validate: (printers) => validateDualPrinters(printers, true),
    build: async (job) => {
      const [, { buildBaleLabelPdf, buildNativeStickerZpl }] = await Promise.all([
        (branding ??= ensureLabelDesignSlotsForPrint()),
        import("./baleLabelPdf"),
      ]);
      assertDirectCurrent();
      const html = job.render();
      if (job.format === "sticker" && nativeSticker) {
        // Conversion failure occurs before any physical submission, so the
        // same verified PDF is safe; no native job is ever blindly retried.
        const nativeZpl = await buildNativeStickerZpl(html, assertDirectCurrent);
        if (nativeZpl) return { nativeZpl };
      }
      return hybridA4 && job.format === "A4"
        ? buildBaleLabelPdf(html, job.format, assertDirectCurrent, { hybridA4: true })
        : buildBaleLabelPdf(html, job.format, assertDirectCurrent);
    },
    submitAll: printLabelRequests,
  };
  const prepare = () => prepareDirectLabelJobs(jobs, deps);
  const finish = async (prepared: PromiseSettledResult<PreparedLabelBatch>) => {
    const result =
      prepared.status === "fulfilled"
        ? await submitPreparedLabelJobs(prepared.value, deps)
        : directLabelFailure(jobs, prepared.reason);
    try {
      assertCurrent();
    } catch {
      return;
    }
    if (result.pending.length === 0) {
      notify({
        title: panelsText("panels.labelsSentToAssigned"),
        description: panelsText("panels.checkThePrinterQueues"),
      });
      showBlockedFallbacks(scope, notify);
      return;
    }
    notify({
      title: panelsText("panels.qzTrayUnavailableBrowser"),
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
  void workstationQueue.enqueue(prepare, finish).catch((error) => {
    try {
      assertCurrent();
    } catch {
      return;
    }
    notify({
      title: panelsText("panels.labelPrintingFailed"),
      description: error instanceof Error ? error.message : panelsText("panels.retryPrinting"),
      variant: "destructive",
    });
    showBlockedFallbacks(scope, notify);
  });
}
