import { printingText } from "@/i18n/catalog/printing";
import { ensureLabelDesignSlotsForPrint } from "./labelHtmlHelpers";
import { getHybridA4Printer, getNativeStickerPrinter } from "./baleLabelFastPrintSettings";
import {
  prepareDirectLabelJobs,
  submitLabelBatch,
  submitPreparedLabelJobs,
  type DirectDeps,
  type DirectResult,
  type LabelPrintJob,
} from "./baleLabelDirectJobs";
import { getAgentPair, submitAgentJob, validateAgentPrinters } from "./hmdPrintAgentClient";
import {
  getAssignedPrinter,
  isDualPrinterMode,
  isHmdAgentMode,
  printLabelRequests,
  validateDualPrinters,
  type PixelPrintFormat,
} from "./zebraPrint";

/** One way to print without browser tabs. `prepare` never touches a printer;
 * the function it returns submits the prepared labels exactly once. */
export type LabelPrintEngine = {
  name: string;
  prepare: (jobs: LabelPrintJob[]) => Promise<() => Promise<DirectResult>>;
};

/** Loads the label artwork once per batch, together with the page renderer. */
function rendererLoader(assertCurrent: () => void) {
  let branding: Promise<void> | undefined;
  return async () => {
    branding ??= ensureLabelDesignSlotsForPrint();
    const [, renderer] = await Promise.all([branding, import("./baleLabelPdf")]);
    assertCurrent();
    return renderer;
  };
}

function qzEngine(assertCompany: () => void): LabelPrintEngine {
  // Snapshot the workstation mapping at click time, rather than silently
  // changing destinations if settings are edited while the job is queued.
  const paperPrinter = getAssignedPrinter("paper"),
    stickerPrinter = getAssignedPrinter("sticker");
  const usesNativeSticker = () => Boolean(stickerPrinter && getNativeStickerPrinter() === stickerPrinter);
  const usesHybridA4 = () => Boolean(paperPrinter && getHybridA4Printer() === paperPrinter);
  const nativeSticker = usesNativeSticker();
  const hybridA4 = usesHybridA4();
  const assertCurrent = () => {
    assertCompany();
    if (
      !isDualPrinterMode() ||
      paperPrinter !== getAssignedPrinter("paper") ||
      stickerPrinter !== getAssignedPrinter("sticker") ||
      nativeSticker !== usesNativeSticker() ||
      hybridA4 !== usesHybridA4()
    )
      throw new Error(printingText("printing.workstationSettingsChanged"));
  };
  const loadRenderer = rendererLoader(assertCurrent);
  const deps: DirectDeps = {
    assertCurrent,
    printer: (job) => (job.format === "sticker" ? stickerPrinter : paperPrinter),
    validate: (printers) => validateDualPrinters(printers, true),
    build: async (job) => {
      const { buildBaleLabelPdf, buildNativeStickerZpl } = await loadRenderer();
      await job.render.prepare?.();
      assertCurrent();
      const html = job.render();
      if (job.format === "sticker" && nativeSticker) {
        // Conversion failure occurs before any physical submission, so the
        // same verified PDF is safe; no native job is ever blindly retried.
        const nativeZpl = await buildNativeStickerZpl(html, assertCurrent);
        if (nativeZpl) return { nativeZpl };
      }
      return hybridA4 && job.format === "A4"
        ? buildBaleLabelPdf(html, job.format, assertCurrent, { hybridA4: true })
        : buildBaleLabelPdf(html, job.format, assertCurrent);
    },
    submitAll: printLabelRequests,
  };
  return {
    name: "QZ Tray",
    prepare: async (jobs) => {
      const prepared = await prepareDirectLabelJobs(jobs, deps);
      return () => submitPreparedLabelJobs(prepared, deps);
    },
  };
}

type AgentRequest = { format: PixelPrintFormat; printer: string; pages: string[]; beforeSend: () => void };

function agentEngine(assertCompany: () => void): LabelPrintEngine {
  const pair = getAgentPair();
  const assertCurrent = () => {
    assertCompany();
    const now = getAgentPair();
    if (!isHmdAgentMode() || now?.token !== pair?.token || now?.paper !== pair?.paper || now?.sticker !== pair?.sticker)
      throw new Error(printingText("printing.workstationSettingsChanged"));
  };
  const loadRenderer = rendererLoader(assertCurrent);
  const deps: DirectDeps<string[], AgentRequest> = {
    assertCurrent,
    printer: (job) => (job.format === "sticker" ? pair?.sticker : pair?.paper) ?? "",
    validate: (printers) => validateAgentPrinters(pair, printers),
    build: async (job) => {
      const renderer = await loadRenderer();
      await job.render.prepare?.();
      assertCurrent();
      return renderer.buildBaleLabelRasterPages(job.render(), job.format, assertCurrent);
    },
    submitAll: (requests) =>
      Promise.allSettled(
        requests.map(({ printer, format, pages, beforeSend }) =>
          submitAgentJob(pair, printer, format, pages, beforeSend)
        )
      ),
  };
  return {
    name: "HMD Print Agent",
    prepare: async (jobs) => {
      const prepared = await prepareDirectLabelJobs(jobs, deps);
      return () =>
        submitLabelBatch(prepared, deps, ({ job, printer, output }, beforeSend) => ({
          format: job.format,
          printer,
          pages: output,
          beforeSend,
        }));
    },
  };
}

/** The engine for the print mode chosen on this PC. */
export function workstationPrintEngine(assertCompany: () => void): LabelPrintEngine {
  return isHmdAgentMode() ? agentEngine(assertCompany) : qzEngine(assertCompany);
}
