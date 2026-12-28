import { printingText } from "@/i18n/catalog/printing";
import { panelsText, PanelsMessage } from "@/i18n/catalog/panels";
import { ToastAction } from "@/components/ui/toast";
import { toast as defaultToast } from "@/hooks/use-toast";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { writeBaleLabelPair, writeBaleLabelWindow } from "./baleLabelPrintWindow";
import { isDualPrinterMode, isHmdAgentMode } from "./zebraPrint";

import { createOrderedLabelPrintQueue } from "./baleLabelPrintQueue";
import { directLabelFailure, type DirectResult, type LabelPrintJob } from "./baleLabelDirectJobs";
import { workstationPrintEngine } from "./baleLabelPrintEngines";
export { executeDirectLabelJobs } from "./baleLabelDirectJobs";
export type { DirectResult, LabelPrintJob } from "./baleLabelDirectJobs";

type PrintWindows = { a4: Window | null; sticker: Window | null };
type Toast = typeof defaultToast;
type PrintOptions = { toast?: Toast; preOpened?: PrintWindows | null; reviewSticker?: boolean };
function closePreOpened(preOpened?: PrintWindows | null): void {
  for (const win of [preOpened?.a4, preOpened?.sticker]) if (win && !win.closed) win.close();
}

const reviewChoice = (job: LabelPrintJob, uncertainJobs: LabelPrintJob[]) => ({
  label: panelsText(job.format === "sticker" ? "panels.viewStickerPrint" : "panels.viewPaperPrint"),
  render: job.render,
  confirmationRequired: uncertainJobs.includes(job),
});

type PairReview = {
  paper: LabelPrintJob;
  sticker: LabelPrintJob;
  open: (job: LabelPrintJob) => Window | null;
  onError: (message: string) => void;
  preOpened?: PrintWindows | null;
  uncertainJobs: LabelPrintJob[];
};

/** Shows both sheets in one review window; false when the browser blocked it. */
function openPairForReview({ paper, sticker, open, onError, preOpened, uncertainJobs }: PairReview): boolean {
  // Keep a single review window. Print a definitely unsent job first;
  // switching to the other sheet is preview-only, never a second submission.
  const [first, second] =
    uncertainJobs.includes(paper) && !uncertainJobs.includes(sticker) ? [sticker, paper] : [paper, sticker];
  const win = open(first) ?? open(second);
  if (!win) return false;
  for (const previous of [preOpened?.a4, preOpened?.sticker])
    if (previous && previous !== win && !previous.closed) previous.close();
  const current = reviewChoice(first, uncertainJobs);
  writeBaleLabelWindow(win, first.render, onError, {
    autoPrint: !current.confirmationRequired,
    reviewMode: true,
    confirmationRequired: current.confirmationRequired,
    current,
    alternate: reviewChoice(second, uncertainJobs),
  });
  return true;
}

function openBrowserJobs(
  jobs: LabelPrintJob[],
  notify: Toast,
  preOpened?: PrintWindows | null,
  uncertainJobs: LabelPrintJob[] = []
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
  if (paper && sticker) {
    if (!uncertainJobs.length) {
      if (!writeBaleLabelPair(open(paper), open(sticker), paper.render, sticker.render, onError))
        failed.push(paper, sticker);
    } else if (!openPairForReview({ paper, sticker, open, onError, preOpened, uncertainJobs })) return jobs;
    return failed;
  }
  for (const job of jobs) {
    const win = open(job);
    const uncertain = uncertainJobs.includes(job);
    if (win)
      writeBaleLabelWindow(win, job.render, onError, {
        autoPrint: !uncertain,
        ...(uncertain ? { reviewMode: true, confirmationRequired: true } : {}),
      });
    else failed.push(job);
  }
  return failed;
}

type BlockedBatch = { jobs: LabelPrintJob[]; uncertainJobs: LabelPrintJob[] };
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
  const batch = state.batches[0];
  if (!batch) return;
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
          if (state.batches[0] !== batch) return;
          state.batches.shift();
          const blocked = openBrowserJobs(batch.jobs, notify, null, batch.uncertainJobs);
          if (blocked.length)
            state.batches.unshift({
              jobs: blocked,
              uncertainJobs: batch.uncertainJobs.filter((job) => blocked.includes(job)),
            });
          showBlockedFallbacks(scope, notify);
        }}
      >
        <PanelsMessage k="panels.openPrintFallback" />
      </ToastAction>
    ),
  });
}

const workstationQueue = createOrderedLabelPrintQueue<() => Promise<DirectResult>>();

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
  const fallback = (pending: LabelPrintJob[], preOpened?: PrintWindows | null, uncertainJobs: LabelPrintJob[] = []) => {
    try {
      assertCurrent();
    } catch {
      closePreOpened(preOpened);
      return;
    }
    const blocked = openBrowserJobs(pending, notify, preOpened, uncertainJobs);
    if (blocked.length)
      pendingFallbacks(scope).batches.push({
        jobs: blocked,
        uncertainJobs: uncertainJobs.filter((job) => blocked.includes(job)),
      });
    showBlockedFallbacks(scope, notify);
  };
  if (!jobs.length) {
    closePreOpened(options.preOpened);
    return;
  }
  // Reuse the exact HTML rendered for the attempted job, including its per-bale copy count.
  jobs = jobs.map((job) => {
    let html: string | undefined;
    return { ...job, render: Object.assign(() => (html ??= job.render()), { prepare: job.render.prepare }) };
  });
  if (options.reviewSticker || (!isDualPrinterMode() && !isHmdAgentMode())) {
    fallback(jobs, options.preOpened, options.reviewSticker ? jobs.filter((job) => job.format === "sticker") : []);
    return;
  }
  closePreOpened(options.preOpened);
  const engine = workstationPrintEngine(assertCurrent);
  const prepare = () => engine.prepare(jobs);
  const finish = async (prepared: PromiseSettledResult<() => Promise<DirectResult>>) => {
    const result = prepared.status === "fulfilled" ? await prepared.value() : directLabelFailure(jobs, prepared.reason);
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
      title: printingText("printing.engineUnavailable", { name: engine.name }),
      description:
        (result.error ?? "") +
        (result.uncertain
          ? " Check the printer queue before printing again."
          : result.sent.length
            ? " Already submitted labels are excluded."
            : ""),
      variant: "destructive",
    });
    fallback(result.pending, null, result.uncertainJobs);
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
