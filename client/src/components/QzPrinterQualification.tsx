import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { generateCombinedLabelsHtml, generateStickerLabelsHtml } from "@/lib/labelHtml";
import { currentVersionedLabelBanners, ensureLabelDesignSlotsForPrint } from "@/lib/labelHtmlHelpers";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import {
  getAssignedPrinter,
  isDualPrinterMode,
  printLabelRequests,
  validateDualPrinters,
  type LabelPrintRequest,
} from "@/lib/zebraPrint";
import {
  enableQualifiedPrinter,
  getHybridA4Printer,
  getNativeStickerPrinter,
  readPrinterQualification,
  setHybridA4Printer,
  setNativeStickerPrinter,
} from "@/lib/baleLabelFastPrintSettings";
import {
  evaluatePrinterQualification,
  QUALIFICATION_ORDER,
  validQualificationSample,
  type PrinterQualification,
  type QualificationFormat,
  type QualificationSample,
  type QualificationVariant,
} from "@/lib/qzPrinterQualification";
import { voidAsync } from "@/lib/voidAsync";

type Session = {
  scope: ReturnType<typeof labelBannerCompanyScope>;
  printer: string;
  other: string;
  design: string;
  seed: number;
  samples: QualificationSample[];
};
type Trial = {
  variant: QualificationVariant;
  reference: string;
  started: number;
  submitted: boolean;
  acknowledgeMs?: number;
  outputMs?: number;
};
type Props = {
  format: QualificationFormat;
  printer: string;
  other: string;
  credential: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
};

const STICKER_NOTE =
  "Only use with ZPL-compatible 12 dots/mm (300-DPI class) printers and 3 × 1.97 inch stock. Other printers keep using PDF.";
const A4_NOTE =
  "Vector barcode with the original 300-DPI artwork and text. Unsupported labels keep using standard PDF.";
const messageOf = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);
const seconds = (ms: number) => (ms / 1000).toFixed(2);

/** Throws unless this comparison still owns the same company and printer assignments. */
function assertRunCurrent(run: Session, owner: Session | null, sticker: boolean) {
  const [own, otherRole] = sticker ? (["sticker", "paper"] as const) : (["paper", "sticker"] as const);
  const scope = run.scope;
  if (
    owner !== run ||
    scope !== labelBannerCompanyScope() ||
    scope.transitioning ||
    scope.companyId === null ||
    !isDualPrinterMode() ||
    run.printer === run.other ||
    getAssignedPrinter(own) !== run.printer ||
    getAssignedPrinter(otherRole) !== run.other
  )
    throw new Error("Company or printer assignment changed. Start a new comparison.");
}

type TestLabel = {
  format: QualificationFormat;
  printer: string;
  variant: QualificationVariant;
  reference: string;
  guard: () => void;
  beforeSend: () => void;
};

/** Builds the standard or accelerated test label for one printer. Nothing is sent here. */
async function buildTestRequest(run: Session, test: TestLabel): Promise<LabelPrintRequest> {
  const sticker = test.format === "sticker";
  const label = {
    referenceNumber: test.reference,
    articleCode: "TEST",
    productName: "PRINTER TEST — DO NOT USE",
    pieces: 1,
    approxWeightKg: "40",
    priorityColor: "#6A5ACD",
  };
  const html = (sticker ? generateStickerLabelsHtml : generateCombinedLabelsHtml)([label], run.design);
  const { buildBaleLabelPdf, buildNativeStickerZpl } = await import("@/lib/baleLabelPdf");
  const { printer, beforeSend } = test;
  if (sticker && test.variant === "accelerated") {
    const raw = await buildNativeStickerZpl(html, test.guard);
    if (!raw) throw new Error("This label cannot use native ZPL. Keep the standard PDF.");
    return { printer, format: "sticker" as const, nativeZpl: raw, beforeSend };
  }
  const accelerated = !sticker && test.variant === "accelerated";
  const options = accelerated ? { hybridA4: true, requireHybridA4: true } : {};
  const pdf = await buildBaleLabelPdf(html, test.format, test.guard, options);
  return { printer, format: test.format, pdf, beforeSend };
}

/** Sends one test label and records when QZ Tray accepted it. Never resends. */
async function sendTestLabel(
  run: Session,
  test: TestLabel,
  trial: { read: () => Trial | null; update: (next: Trial) => void }
) {
  test.guard();
  const request = await buildTestRequest(run, test);
  test.guard();
  const [result] = await printLabelRequests([request]);
  if (!result || result.status !== "fulfilled")
    throw result?.status === "rejected" ? result.reason : new Error("QZ did not acknowledge the test.");
  test.guard();
  const active = trial.read();
  if (!active || active.reference !== test.reference || !active.submitted)
    throw new Error("Test submission was not confirmed.");
  trial.update({ ...active, acknowledgeMs: performance.now() - active.started });
}

export function QzPrinterQualification(props: Props) {
  const { format, printer, other, credential, busy, setBusy } = props;
  const sticker = format === "sticker";
  const [saved, setSaved] = useState(() =>
    (sticker ? getNativeStickerPrinter() : getHybridA4Printer()) === printer
      ? readPrinterQualification(format, printer)
      : null
  );
  const [compatible, setCompatible] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [samples, setSamples] = useState<QualificationSample[]>([]);
  const [error, setError] = useState("");
  const { trial, pending, clearTrial, updateTrial, ...scan } = useTrialState();
  const { scanned, quality, setScanned, setQuality } = scan;
  const [ownership, current] = [useRef(false), useRef<Session | null>(null)];
  const title = sticker ? "Native thermal ZPL" : "Accelerated A4 PDF";
  const assertCurrent = (run: Session) => assertRunCurrent(run, current.current, sticker);
  const giveBack = () => {
    if (!ownership.current) return;
    ownership.current = false;
    setBusy(false);
  };

  function disable() {
    if (sticker) setNativeStickerPrinter("");
    else setHybridA4Printer("");
    setSaved(null);
  }
  function release() {
    current.current = null;
    clearTrial();
    setSession(null);
    setSamples([]);
    setError("");
    setInitializing(false);
    giveBack();
  }
  useUnmountRelease(current, pending, ownership, setBusy);

  async function start() {
    const ready = credential && printer && other && printer !== other && isDualPrinterMode();
    if (busy || ownership.current || !ready || (sticker && !compatible)) return;
    ownership.current = true;
    setBusy(true);
    setInitializing(true);
    try {
      disable();
      const scope = labelBannerCompanyScope();
      if (scope.transitioning || scope.companyId === null) throw new Error("Select a company first.");
      const seed = 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 899996);
      const run: Session = { scope, printer, other, design: NO_LABEL_BRANDING, seed, samples: [] };
      current.current = run;
      // Warm the signed connection and load the same artwork for both formats.
      await validateDualPrinters([printer, other]);
      await ensureLabelDesignSlotsForPrint();
      assertCurrent(run);
      run.design = currentVersionedLabelBanners()[0]?.slug ?? NO_LABEL_BRANDING;
      setSamples([]);
      setSession(run);
      setError("");
    } catch (cause) {
      if (!ownership.current) return;
      release();
      const description = messageOf(cause, "Check QZ Tray and the printer assignments.");
      toast({ title: "Printer qualification could not start", description, variant: "destructive" });
    } finally {
      if (ownership.current) setInitializing(false);
    }
  }

  async function sendTest() {
    const run = current.current;
    if (!run || pending.current || error || run.samples.length >= QUALIFICATION_ORDER.length) return;
    const variant = QUALIFICATION_ORDER[run.samples.length];
    const reference = "TEST-" + String(run.seed + run.samples.length);
    clearTrial();
    updateTrial({ variant, reference, started: performance.now(), submitted: false });
    const guard = () => assertCurrent(run);
    const beforeSend = () => {
      guard();
      const active = pending.current;
      if (!active || active.reference !== reference) throw new Error("Test was cancelled.");
      updateTrial({ ...active, submitted: true });
    };
    const test = { format, printer, variant, reference, guard, beforeSend };
    try {
      await sendTestLabel(run, test, { read: () => pending.current, update: updateTrial });
    } catch (cause) {
      if (current.current !== run) return;
      setError(
        messageOf(cause, "Test print failed.") +
          " Check the actual printer and queue before another test. Nothing will be resent automatically."
      );
    }
  }

  function markOutput() {
    const [run, active] = [current.current, pending.current];
    if (!run || !active || !active.submitted || active.outputMs !== undefined || error) return;
    try {
      assertCurrent(run);
      updateTrial({ ...active, outputMs: performance.now() - active.started });
    } catch (cause) {
      setError(messageOf(cause, "Test invalidated."));
    }
  }
  function record() {
    const [run, active] = [current.current, pending.current];
    if (!run || !active || active.acknowledgeMs === undefined || active.outputMs === undefined || error) return;
    const { variant, reference, acknowledgeMs, outputMs } = active;
    const sample: QualificationSample = {
      ...{ variant, reference, acknowledgeMs, outputMs },
      ...{ scannedReference: scanned.trim(), qualityConfirmed: quality },
    };
    try {
      assertCurrent(run);
      if (!validQualificationSample(sample))
        throw new Error("Scan the correct test barcode, verify the output and complete the trial within two minutes.");
      run.samples.push(sample);
      setSamples([...run.samples]);
      clearTrial();
    } catch (cause) {
      setError(messageOf(cause, "Test invalidated."));
    }
  }
  function enable() {
    const run = current.current;
    if (!run || error) return;
    try {
      assertCurrent(run);
      const qualified: PrinterQualification = {
        ...{ format, printer: run.printer },
        ...{ qualifiedAt: Date.now(), samples: [...run.samples] },
      };
      enableQualifiedPrinter(qualified);
      setSaved(qualified);
      release();
      const description = "Qualified for this browser and selected printer. Manual fallback remains available.";
      toast({ title: title + " enabled", description });
    } catch (cause) {
      setError(messageOf(cause, "Cannot save qualification."));
    }
  }

  const comparison = evaluatePrinterQualification(samples);
  const previous = saved && evaluatePrinterQualification(saved.samples);
  const inflight = trial && trial.acknowledgeMs === undefined && !error;
  const canStart = !busy && credential && !!printer && !!other && printer !== other && (!sticker || compatible);
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Label>{title + (saved ? " — enabled" : "")}</Label>
      <p className="text-xs text-muted-foreground">{sticker ? STICKER_NOTE : A4_NOTE}</p>
      {!session && !initializing && (
        <StartPanel
          {...{ sticker, busy, canStart, compatible, setCompatible, previous }}
          saved={!!saved}
          onStart={voidAsync(start)}
          onDisable={disable}
        />
      )}
      {initializing && <p className="text-sm">Preparing the comparison…</p>}
      {session && (
        <>
          <SessionProgress session={session} samples={samples} />
          {!trial && !comparison && !error && (
            <Button size="sm" onClick={voidAsync(sendTest)}>
              Print {QUALIFICATION_ORDER[samples.length]} test
            </Button>
          )}
          {trial && !error && (
            <TrialSteps
              {...{ format, trial, scanned, quality, setScanned, setQuality }}
              onOutput={markOutput}
              onVerify={record}
            />
          )}
          {comparison && <ComparisonResult comparison={comparison} error={error} onEnable={enable} />}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <Button size="sm" variant="outline" disabled={!!inflight} onClick={release}>
            Keep standard PDF / close test
          </Button>
        </>
      )}
    </div>
  );
}

/** The test label in progress, kept in a ref too so async steps read the latest one, and its scan and quality check. */
function useTrialState() {
  const [trial, setTrial] = useState<Trial | null>(null);
  const [scanned, setScanned] = useState("");
  const [quality, setQuality] = useState(false);
  const pending = useRef<Trial | null>(null);
  const clearTrial = () => {
    pending.current = null;
    setTrial(null);
    setScanned("");
    setQuality(false);
  };
  const updateTrial = (next: Trial) => {
    pending.current = next;
    setTrial(next);
  };
  return { trial, pending, clearTrial, updateTrial, scanned, setScanned, quality, setQuality };
}

/** Releases the comparison and the shared busy flag when the panel unmounts. */
function useUnmountRelease(
  current: MutableRefObject<Session | null>,
  pending: MutableRefObject<Trial | null>,
  ownership: MutableRefObject<boolean>,
  setBusy: (busy: boolean) => void
) {
  useEffect(
    () => () => {
      current.current = null;
      pending.current = null;
      if (!ownership.current) return;
      ownership.current = false;
      setBusy(false);
    },
    [current, pending, ownership, setBusy]
  );
}

/** The operator's steps for one test label: mark the physical output, scan it and confirm the quality. */
function TrialSteps(props: {
  format: QualificationFormat;
  trial: Trial;
  scanned: string;
  quality: boolean;
  setScanned: (value: string) => void;
  setQuality: (value: boolean) => void;
  onOutput: () => void;
  onVerify: () => void;
}) {
  const { format, trial, scanned, quality, setScanned, setQuality } = props;
  const verified = trial.acknowledgeMs !== undefined && trial.outputMs !== undefined;
  const scanId = format + "-qualification-scan";
  return (
    <>
      <p className="text-xs">
        Test {trial.reference}. Press the button as soon as the whole label has physically exited the printer, not when
        QZ accepts it.
      </p>
      <Button size="sm" disabled={!trial.submitted || trial.outputMs !== undefined} onClick={props.onOutput}>
        {trial.outputMs === undefined ? "Label finished printing" : "Physical time recorded"}
      </Button>
      {trial.acknowledgeMs === undefined && <p className="text-xs text-muted-foreground">Waiting for QZ acceptance…</p>}
      {verified && (
        <>
          <Label htmlFor={scanId}>Scan the printed test barcode</Label>
          <Input
            id={scanId}
            autoComplete="off"
            value={scanned}
            onChange={(e) => setScanned(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={quality} onChange={(e) => setQuality(e.target.checked)} />
            Correct size and orientation; no clipping; logo, text, REF and priority letter S are clear
            {format === "sticker" ? " in monochrome." : " and priority color is correct."}
          </label>
          <Button size="sm" disabled={!quality || scanned.trim() !== trial.reference} onClick={props.onVerify}>
            Verify this test
          </Button>
        </>
      )}
    </>
  );
}

/** The measured averages and, only when accelerated printing was consistently faster, the switch to enable it. */
function ComparisonResult(props: {
  comparison: NonNullable<ReturnType<typeof evaluatePrinterQualification>>;
  error: string;
  onEnable: () => void;
}) {
  const { comparison } = props;
  return (
    <div className="space-y-2">
      <p className="text-sm">
        Average physical time: standard {seconds(comparison.standardMs)}s; accelerated{" "}
        {seconds(comparison.acceleratedMs)}s.
      </p>
      <p className="text-xs">
        {comparison.faster
          ? "Both accelerated trials were faster, and the gain exceeds the timing margin."
          : "No consistent speed gain. Keep standard PDF enabled."}
      </p>
      {comparison.faster && (
        <Button size="sm" disabled={!!props.error} onClick={props.onEnable}>
          Enable faster printing
        </Button>
      )}
    </div>
  );
}

/** Before a comparison: the last qualified result, the ZPL confirmation and the start button. */
function StartPanel(props: {
  sticker: boolean;
  busy: boolean;
  canStart: boolean;
  compatible: boolean;
  setCompatible: (value: boolean) => void;
  previous: ReturnType<typeof evaluatePrinterQualification> | null;
  saved: boolean;
  onStart: () => void;
  onDisable: () => void;
}) {
  const { sticker, busy, previous, saved } = props;
  return (
    <>
      {previous && (
        <p className="text-sm">
          Last qualified: standard {seconds(previous.standardMs)}s → accelerated {seconds(previous.acceleratedMs)}s
          (operator-measured).
        </p>
      )}
      {sticker && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            disabled={busy}
            checked={props.compatible}
            onChange={(e) => props.setCompatible(e.target.checked)}
          />
          I confirmed this printer supports ZPL at 12 dots/mm with the correct stock.
        </label>
      )}
      <p className="text-xs text-muted-foreground">
        Warm up using the standard test above. Keep this PC and printer idle; compare four test labels and scan each
        one. No stock records are created.
      </p>
      <Button size="sm" variant="outline" disabled={!props.canStart} onClick={props.onStart}>
        {saved ? "Retest speed and quality" : "Compare print speed and quality"}
      </Button>
      {saved && (
        <Button size="sm" variant="outline" disabled={busy} onClick={props.onDisable}>
          Use standard PDF
        </Button>
      )}
    </>
  );
}

/** How many tests are verified, which artwork they use, and each verified timing. */
function SessionProgress({ session, samples }: { session: Session; samples: QualificationSample[] }) {
  return (
    <>
      <p className="text-sm">
        {samples.length} of {QUALIFICATION_ORDER.length} tests verified.{" "}
        {session.design === NO_LABEL_BRANDING ? "No logo configured." : "Using current company artwork."}
      </p>
      {samples.map((s) => (
        <p key={s.reference} className="text-xs">
          {s.variant === "standard" ? "Standard" : "Accelerated"}: {seconds(s.outputMs)}s physical /{" "}
          {seconds(s.acknowledgeMs)}s QZ accepted
        </p>
      ))}
    </>
  );
}
