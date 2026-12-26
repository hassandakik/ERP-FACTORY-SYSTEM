/** The test label being printed and measured: send it, time it, scan it, and accept it as a sample. */
import { useCallback, useRef, useState, type RefObject } from "react";
import { generateCombinedLabelsHtml, generateStickerLabelsHtml } from "@/lib/labelHtml";
import { printLabelRequests, type LabelPrintRequest } from "@/lib/zebraPrint";
import {
  QUALIFICATION_ORDER,
  validQualificationSample,
  type QualificationFormat,
  type QualificationSample,
  type QualificationVariant,
} from "@/lib/qzPrinterQualification";
import type { Session } from "./usePrinterQualification";
import { printingText } from "@/i18n/catalog/printing";

export type Trial = {
  variant: QualificationVariant;
  reference: string;
  started: number;
  submitted: boolean;
  acknowledgeMs?: number;
  outputMs?: number;
};

/** A marked test label in the format under trial. `submitting` runs just before it goes to the printer. */
async function buildTestRequest(
  run: Session,
  test: { format: QualificationFormat; variant: QualificationVariant; reference: string },
  guard: () => void,
  submitting: () => void
): Promise<LabelPrintRequest> {
  const { format, variant, reference } = test;
  const { printer } = run;
  const sticker = format === "sticker";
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
  const beforeSend = () => {
    guard();
    submitting();
  };
  if (sticker && variant === "accelerated") {
    const raw = await buildNativeStickerZpl(html, guard);
    if (!raw) throw new Error(printingText("printing.thisLabelCannotUse"));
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

export const messageOf = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);

/** The test print being judged, with what the user scanned and confirmed about it. */
function useTrialEntry() {
  const [trial, setTrial] = useState<Trial | null>(null);
  const [scanned, setScanned] = useState("");
  const [quality, setQuality] = useState(false);
  const pending = useRef<Trial | null>(null);
  function updateTrial(next: Trial) {
    pending.current = next;
    setTrial(next);
  }
  /** Enough while unmounting, when no state may be set. */
  const forgetTrial = useCallback(() => {
    pending.current = null;
  }, []);
  function clearTrial() {
    forgetTrial();
    setTrial(null);
    setScanned("");
    setQuality(false);
  }
  return { trial, scanned, quality, pending, setScanned, setQuality, updateTrial, forgetTrial, clearTrial };
}

/** Prints one test label and records when QZ took it; throws when the trial changed meanwhile. */
async function printTest(
  run: Session,
  test: { format: QualificationFormat; variant: Trial["variant"]; reference: string },
  trial: {
    assertCurrent: (run: Session) => void;
    pending: RefObject<Trial | null>;
    updateTrial: (next: Trial) => void;
  }
) {
  const { assertCurrent, updateTrial } = trial;
  // Read through a function: the trial changes while a print is awaited.
  const activeTrial = () => (trial.pending.current?.reference === test.reference ? trial.pending.current : null);
  const request = await buildTestRequest(
    run,
    test,
    () => assertCurrent(run),
    () => {
      const active = activeTrial();
      if (!active) throw new Error(printingText("printing.testWasCancelled"));
      updateTrial({ ...active, submitted: true });
    }
  );
  assertCurrent(run);
  const [result] = await printLabelRequests([request]);
  if (!result || result.status !== "fulfilled")
    throw result?.status === "rejected" ? result.reason : new Error(printingText("printing.qzDidNotAcknowledge"));
  assertCurrent(run);
  const active = activeTrial();
  if (!active?.submitted) throw new Error(printingText("printing.testSubmissionWasNot"));
  updateTrial({ ...active, acknowledgeMs: performance.now() - active.started });
}

/** The finished test with both times, or null while one of them is still missing. */
function timedSample(active: Trial, scanned: string, quality: boolean): QualificationSample | null {
  const { acknowledgeMs, outputMs, reference, variant } = active;
  if (acknowledgeMs === undefined || outputMs === undefined) return null;
  return {
    variant,
    reference,
    scannedReference: scanned.trim(),
    acknowledgeMs,
    outputMs,
    qualityConfirmed: quality,
  };
}

export function useQualificationTrial({
  format,
  current,
  assertCurrent,
  error,
  setError,
  onVerified,
}: {
  format: QualificationFormat;
  current: RefObject<Session | null>;
  /** Throws once the company or the printer assignment is no longer the one being compared. */
  assertCurrent: (run: Session) => void;
  error: string;
  setError: (message: string) => void;
  onVerified: (samples: QualificationSample[]) => void;
}) {
  const { trial, scanned, quality, pending, setScanned, setQuality, updateTrial, forgetTrial, clearTrial } =
    useTrialEntry();

  async function sendTest() {
    const run = current.current;
    if (!run || pending.current || error || run.samples.length >= QUALIFICATION_ORDER.length) return;
    const variant = QUALIFICATION_ORDER[run.samples.length];
    const reference = "TEST-" + String(run.seed + run.samples.length);
    const next: Trial = { variant, reference, started: performance.now(), submitted: false };
    updateTrial(next);
    setScanned("");
    setQuality(false);
    try {
      assertCurrent(run);
      await printTest(run, { format, variant, reference }, { assertCurrent, pending, updateTrial });
    } catch (cause) {
      if (current.current === run)
        setError(
          printingText("printing.failedCheckTheActualPrinter", {
            failed: messageOf(cause, printingText("printing.testPrintFailed2")),
          })
        );
    }
  }

  function markOutput() {
    const run = current.current,
      active = pending.current;
    if (!run || !active || !active.submitted || active.outputMs !== undefined || error) return;
    try {
      assertCurrent(run);
      updateTrial({ ...active, outputMs: performance.now() - active.started });
    } catch (cause) {
      setError(messageOf(cause, printingText("printing.testInvalidated")));
    }
  }
  function record() {
    const run = current.current,
      active = pending.current;
    if (!run || !active || error) return;
    const sample = timedSample(active, scanned, quality);
    if (!sample) return;
    try {
      assertCurrent(run);
      if (!validQualificationSample(sample)) throw new Error(printingText("printing.scanTheCorrectTest"));
      run.samples.push(sample);
      onVerified([...run.samples]);
      clearTrial();
    } catch (cause) {
      setError(messageOf(cause, printingText("printing.testInvalidated")));
    }
  }
  return { clearTrial, forgetTrial, markOutput, quality, record, scanned, sendTest, setQuality, setScanned, trial };
}
