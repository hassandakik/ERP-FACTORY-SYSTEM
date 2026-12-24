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
export { executeDirectLabelJobs } from "./baleLabelDirectJobs";
export type { DirectResult, LabelPrintJob } from "./baleLabelDirectJobs";

type PrintWindows = { a4: Window | null; sticker: Window | null };
type Toast = typeof defaultToast;
type PrintOptions = { toast?: Toast; preOpened?: PrintWindows | null };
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
      if (!services.writeBaleLabelPair(w1, w2, paper.render, sticker.render, onError)) failed.push(paper, sticker);
    } else if (pendingWindow) {
      // Uncertain printer acknowledgment: show both pending jobs for human
      // inspection, but never auto-print a possible duplicate.
      const first = w1 ? paper : sticker,
        second = w1 ? sticker : paper;
      services.writeBaleLabelWindow(pendingWindow, first.render, onError, {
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
      if (w1 && w2 && w1 !== w2) services.writeBaleLabelWindow(w2, sticker.render, onError, { autoPrint: false });
    } else failed.push(paper, sticker);
  }
  for (const job of jobs) {
    if (paper && sticker && (job === paper || job === sticker)) continue;
    const win = open(job);
    if (win) services.writeBaleLabelWindow(win, job.render, onError, { autoPrint: !manual });
    else failed.push(job);
  }
  return failed;
}

type BlockedBatch = { jobs: LabelPrintJob[]; manual: boolean };

/** What routing needs from the printers, the label designs and the print windows. */
const defaultServices = {
  getAssignedPrinter,
  isDualPrinterMode,
  validateDualPrinters,
  printLabelRequests,
  ensureLabelDesignSlotsForPrint,
  loadPdf: (): Promise<Pick<typeof import("./baleLabelPdf"), "buildBaleLabelPdf" | "buildNativeStickerZpl">> =>
    import("./baleLabelPdf"),
  writeBaleLabelPair,
  writeBaleLabelWindow,
};
export type LabelPrintingServices = typeof defaultServices;
let services: LabelPrintingServices = defaultServices;

/** Replaces some printing services for one test; returns the function that restores them. */
export function _testOnly_setLabelPrintingServices(overrides: Partial<LabelPrintingServices>): () => void {
  services = { ...defaultServices, ...overrides };
  return () => {
    services = defaultServices;
  };
}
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
    title: "Print popups blocked",
    description:
      state.batches.length + " batch(es) waiting for manual fallback. No stock or scan assignment will be recreated.",
    variant: "destructive",
    duration: 60000,
    action: (
      <ToastAction
        altText="Open remaining print windows"
        onClick={() => {
          if (scope !== labelBannerCompanyScope() || scope.transitioning || state !== blockedFallbacks) return;
          const batch = state.batches.shift();
          if (!batch) return;
          const blocked = openBrowserJobs(batch.jobs, notify, null, batch.manual);
          if (blocked.length) state.batches.unshift({ jobs: blocked, manual: batch.manual });
          showBlockedFallbacks(scope, notify);
        }}
      >
        Open print fallback
      </ToastAction>
    ),
  });
}

const workstationQueue = createOrderedLabelPrintQueue<PreparedLabelBatch>();

/** The assigned printers and the fast formats qualified for them, as they are now. */
function workstationSnapshot() {
  const [paperPrinter, stickerPrinter] = [services.getAssignedPrinter("paper"), services.getAssignedPrinter("sticker")];
  return {
    paperPrinter,
    stickerPrinter,
    nativeSticker: Boolean(stickerPrinter && getNativeStickerPrinter() === stickerPrinter),
    hybridA4: Boolean(paperPrinter && getHybridA4Printer() === paperPrinter),
  };
}
const WORKSTATION_KEYS = ["paperPrinter", "stickerPrinter", "nativeSticker", "hybridA4"] as const;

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
  if (!services.isDualPrinterMode()) {
    fallback(jobs, options.preOpened);
    return;
  }
  closePreOpened(options.preOpened);
  // Snapshot the workstation mapping at click time, rather than silently
  // changing destinations if settings are edited while the job is queued.
  const snapshot = workstationSnapshot();
  const { paperPrinter, stickerPrinter, nativeSticker, hybridA4 } = snapshot;
  const assertDirectCurrent = () => {
    assertCurrent();
    const now = workstationSnapshot();
    if (!services.isDualPrinterMode() || WORKSTATION_KEYS.some((key) => snapshot[key] !== now[key]))
      throw new Error("Print workstation settings changed. Use the manual print fallback.");
  };
  let branding: Promise<void> | undefined;
  const deps: DirectDeps = {
    assertCurrent: assertDirectCurrent,
    printer: (job) => (job.format === "sticker" ? stickerPrinter : paperPrinter),
    validate: (printers) => services.validateDualPrinters(printers, true),
    build: async (job) => {
      const [, { buildBaleLabelPdf, buildNativeStickerZpl }] = await Promise.all([
        (branding ??= services.ensureLabelDesignSlotsForPrint()),
        services.loadPdf(),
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
    submitAll: (requests) => services.printLabelRequests(requests),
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
      notify({ title: "Labels sent to assigned printers", description: "Check the printer queues for completion." });
      showBlockedFallbacks(scope, notify);
      return;
    }
    notify({
      title: "QZ Tray unavailable — browser fallback",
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
      title: "Label printing failed",
      description: error instanceof Error ? error.message : "Retry printing.",
      variant: "destructive",
    });
    showBlockedFallbacks(scope, notify);
  });
}
