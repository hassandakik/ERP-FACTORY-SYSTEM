import { toast } from "@/hooks/use-toast";
import { enableQualifiedPrinter } from "@/lib/baleLabelFastPrintSettings";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { generateCombinedLabelsHtml, generateStickerLabelsHtml } from "@/lib/labelHtml";
import { currentVersionedLabelBanners, ensureLabelDesignSlotsForPrint } from "@/lib/labelHtmlHelpers";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import {
  QUALIFICATION_ORDER,
  validQualificationSample,
  type PrinterQualification,
  type QualificationSample,
} from "@/lib/qzPrinterQualification";
import {
  getAssignedPrinter,
  isDualPrinterMode,
  printLabelRequests,
  validateDualPrinters,
  type LabelPrintRequest,
} from "@/lib/zebraPrint";
import type { Qualification, Session, Trial } from "./useQualificationState";

export const qualificationTitle = (sticker: boolean) => (sticker ? "Native thermal ZPL" : "Accelerated A4 PDF");

const samePrinters = (q: Qualification, run: Session) =>
  isDualPrinterMode() &&
  run.printer !== run.other &&
  getAssignedPrinter(q.sticker ? "sticker" : "paper") === run.printer &&
  getAssignedPrinter(q.sticker ? "paper" : "sticker") === run.other;

function assertCurrent(q: Qualification, run: Session) {
  const { scope } = run;
  const sameCompany = scope === labelBannerCompanyScope() && !scope.transitioning && scope.companyId !== null;
  if (q.current.current !== run || !sameCompany || !samePrinters(q, run))
    throw new Error("Company or printer assignment changed. Start a new comparison.");
}

export const startBlocked = (q: Qualification) =>
  q.busy || !q.credential || !q.printer || !q.other || q.printer === q.other || (q.sticker && !q.compatible);

async function beginRun(q: Qualification) {
  const scope = labelBannerCompanyScope();
  if (scope.transitioning || scope.companyId === null) throw new Error("Select a company first.");
  const run: Session = {
    scope,
    printer: q.printer,
    other: q.other,
    design: NO_LABEL_BRANDING,
    seed: 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 899996),
    samples: [],
  };
  q.current.current = run;
  // Warm the signed connection and load the same artwork for both formats.
  await validateDualPrinters([q.printer, q.other]);
  await ensureLabelDesignSlotsForPrint();
  assertCurrent(q, run);
  run.design = currentVersionedLabelBanners()[0]?.slug ?? NO_LABEL_BRANDING;
  q.setSamples([]);
  q.setSession(run);
  q.setError("");
}

const messageOf = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);

export async function start(q: Qualification) {
  if (startBlocked(q) || q.ownership.current || !isDualPrinterMode()) return;
  q.ownership.current = true;
  q.setBusy(true);
  q.setInitializing(true);
  try {
    q.disable();
    await beginRun(q);
  } catch (cause) {
    if (q.ownership.current) {
      q.release();
      toast({
        title: "Printer qualification could not start",
        description: messageOf(cause, "Check QZ Tray and the printer assignments."),
        variant: "destructive",
      });
    }
  } finally {
    if (q.ownership.current) q.setInitializing(false);
  }
}

/** Builds the test label in the format this trial measures. */
async function buildTestRequest(q: Qualification, run: Session, next: Trial): Promise<LabelPrintRequest> {
  const { variant, reference } = next;
  const { format, printer, sticker } = q;
  const label = {
    referenceNumber: reference,
    articleCode: "TEST",
    productName: "PRINTER TEST — DO NOT USE",
    pieces: 1,
    approxWeightKg: "40",
    priorityColor: "#6A5ACD",
  };
  const html = (sticker ? generateStickerLabelsHtml : generateCombinedLabelsHtml)([label], run.design);
  const { buildBaleLabelPdf, buildNativeStickerZpl } = await import("@/lib/baleLabelPdf");
  const guard = () => assertCurrent(q, run);
  const beforeSend = () => {
    guard();
    const active = q.pending.current;
    if (!active || active.reference !== reference) throw new Error("Test was cancelled.");
    q.updateTrial({ ...active, submitted: true });
  };
  if (sticker && variant === "accelerated") {
    const raw = await buildNativeStickerZpl(html, guard);
    if (!raw) throw new Error("This label cannot use native ZPL. Keep the standard PDF.");
    return { printer, format: "sticker", nativeZpl: raw, beforeSend };
  }
  const accelerated = !sticker && variant === "accelerated";
  const pdf = await buildBaleLabelPdf(
    html,
    format,
    guard,
    accelerated ? { hybridA4: true, requireHybridA4: true } : {}
  );
  return { printer, format, pdf, beforeSend };
}

async function printTest(q: Qualification, run: Session, next: Trial) {
  assertCurrent(q, run);
  const request = await buildTestRequest(q, run, next);
  assertCurrent(q, run);
  const [result] = await printLabelRequests([request]);
  if (!result || result.status !== "fulfilled")
    throw result?.status === "rejected" ? result.reason : new Error("QZ did not acknowledge the test.");
  assertCurrent(q, run);
  const active = q.pending.current;
  if (!active || active.reference !== next.reference || !active.submitted)
    throw new Error("Test submission was not confirmed.");
  q.updateTrial({ ...active, acknowledgeMs: performance.now() - active.started });
}

export async function sendTest(q: Qualification) {
  const run = q.current.current;
  if (!run || q.pending.current || q.error || run.samples.length >= QUALIFICATION_ORDER.length) return;
  const next: Trial = {
    variant: QUALIFICATION_ORDER[run.samples.length],
    reference: "TEST-" + String(run.seed + run.samples.length),
    started: performance.now(),
    submitted: false,
  };
  q.updateTrial(next);
  q.setScanned("");
  q.setQuality(false);
  try {
    await printTest(q, run, next);
  } catch (cause) {
    if (q.current.current === run)
      q.setError(
        messageOf(cause, "Test print failed.") +
          " Check the actual printer and queue before another test. Nothing will be resent automatically."
      );
  }
}

export function markOutput(q: Qualification) {
  const run = q.current.current,
    active = q.pending.current;
  if (!run || !active || !active.submitted || active.outputMs !== undefined || q.error) return;
  try {
    assertCurrent(q, run);
    q.updateTrial({ ...active, outputMs: performance.now() - active.started });
  } catch (cause) {
    q.setError(messageOf(cause, "Test invalidated."));
  }
}

function completedSample(q: Qualification, trial: Trial): QualificationSample | null {
  const { variant, reference, acknowledgeMs, outputMs } = trial;
  if (acknowledgeMs === undefined || outputMs === undefined) return null;
  const scannedReference = q.scanned.trim();
  return { variant, reference, scannedReference, acknowledgeMs, outputMs, qualityConfirmed: q.quality };
}

export function record(q: Qualification) {
  const run = q.current.current,
    active = q.pending.current;
  const sample = active && completedSample(q, active);
  if (!run || !sample || q.error) return;
  try {
    assertCurrent(q, run);
    if (!validQualificationSample(sample))
      throw new Error("Scan the correct test barcode, verify the output and complete the trial within two minutes.");
    run.samples.push(sample);
    q.setSamples([...run.samples]);
    q.pending.current = null;
    q.setTrial(null);
    q.setScanned("");
    q.setQuality(false);
  } catch (cause) {
    q.setError(messageOf(cause, "Test invalidated."));
  }
}

export function enable(q: Qualification) {
  const run = q.current.current;
  if (!run || q.error) return;
  try {
    assertCurrent(q, run);
    const record: PrinterQualification = {
      format: q.format,
      printer: run.printer,
      qualifiedAt: Date.now(),
      samples: [...run.samples],
    };
    enableQualifiedPrinter(record);
    q.setSaved(record);
    q.release();
    toast({
      title: qualificationTitle(q.sticker) + " enabled",
      description: "Qualified for this browser and selected printer. Manual fallback remains available.",
    });
  } catch (cause) {
    q.setError(messageOf(cause, "Cannot save qualification."));
  }
}
