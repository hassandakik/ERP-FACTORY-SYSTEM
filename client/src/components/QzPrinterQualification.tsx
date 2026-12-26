import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useEffect, useRef, useState } from "react";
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

export function QzPrinterQualification({ format, printer, other, credential, busy, setBusy }: Props) {
  const [saved, setSaved] = useState(() =>
    (format === "sticker" ? getNativeStickerPrinter() : getHybridA4Printer()) === printer
      ? readPrinterQualification(format, printer)
      : null
  );
  const [compatible, setCompatible] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [samples, setSamples] = useState<QualificationSample[]>([]);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [scanned, setScanned] = useState("");
  const [quality, setQuality] = useState(false);
  const [error, setError] = useState("");
  const ownership = useRef(false);
  const current = useRef<Session | null>(null);
  const pending = useRef<Trial | null>(null);
  const sticker = format === "sticker";
  const title = sticker ? "Native thermal ZPL" : "Accelerated A4 PDF";

  function disable() {
    if (sticker) setNativeStickerPrinter("");
    else setHybridA4Printer("");
    setSaved(null);
  }
  function release() {
    current.current = null;
    pending.current = null;
    setSession(null);
    setTrial(null);
    setSamples([]);
    setError("");
    setInitializing(false);
    setScanned("");
    setQuality(false);
    if (ownership.current) {
      ownership.current = false;
      setBusy(false);
    }
  }
  useEffect(
    () => () => {
      current.current = null;
      pending.current = null;
      if (ownership.current) {
        ownership.current = false;
        setBusy(false);
      }
    },
    [setBusy]
  );

  function assertCurrent(run: Session) {
    if (
      current.current !== run ||
      run.scope !== labelBannerCompanyScope() ||
      run.scope.transitioning ||
      run.scope.companyId === null ||
      !isDualPrinterMode() ||
      run.printer === run.other ||
      getAssignedPrinter(sticker ? "sticker" : "paper") !== run.printer ||
      getAssignedPrinter(sticker ? "paper" : "sticker") !== run.other
    )
      throw new Error("Company or printer assignment changed. Start a new comparison.");
  }
  function updateTrial(next: Trial) {
    pending.current = next;
    setTrial(next);
  }
  async function start() {
    if (
      busy ||
      ownership.current ||
      !credential ||
      !printer ||
      !other ||
      printer === other ||
      !isDualPrinterMode() ||
      (sticker && !compatible)
    )
      return;
    ownership.current = true;
    setBusy(true);
    setInitializing(true);
    try {
      disable();
      const scope = labelBannerCompanyScope();
      if (scope.transitioning || scope.companyId === null) throw new Error("Select a company first.");
      const run: Session = {
        scope,
        printer,
        other,
        design: NO_LABEL_BRANDING,
        seed: 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 899996),
        samples: [],
      };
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
      if (ownership.current) {
        release();
        toast({
          title: "Printer qualification could not start",
          description: cause instanceof Error ? cause.message : "Check QZ Tray and the printer assignments.",
          variant: "destructive",
        });
      }
    } finally {
      if (ownership.current) setInitializing(false);
    }
  }

  // Read through a function: the trial changes while a print is awaited.
  const currentTrial = () => pending.current;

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
      const guard = () => assertCurrent(run);
      const beforeSend = () => {
        guard();
        const active = pending.current;
        if (!active || active.reference !== reference) throw new Error("Test was cancelled.");
        updateTrial({ ...active, submitted: true });
      };
      let request: LabelPrintRequest;
      if (sticker && variant === "accelerated") {
        const raw = await buildNativeStickerZpl(html, guard);
        if (!raw) throw new Error("This label cannot use native ZPL. Keep the standard PDF.");
        request = { printer, format: "sticker" as const, nativeZpl: raw, beforeSend };
      } else {
        const accelerated = !sticker && variant === "accelerated";
        const pdf = await buildBaleLabelPdf(
          html,
          format,
          guard,
          accelerated ? { hybridA4: true, requireHybridA4: true } : {}
        );
        request = { printer, format, pdf, beforeSend };
      }
      guard();
      const [result] = await printLabelRequests([request]);
      if (!result || result.status !== "fulfilled")
        throw result?.status === "rejected" ? result.reason : new Error("QZ did not acknowledge the test.");
      guard();
      const active = currentTrial();
      if (!active || active.reference !== reference || !active.submitted)
        throw new Error("Test submission was not confirmed.");
      updateTrial({ ...active, acknowledgeMs: performance.now() - active.started });
    } catch (cause) {
      if (current.current === run)
        setError(
          (cause instanceof Error ? cause.message : "Test print failed.") +
            " Check the actual printer and queue before another test. Nothing will be resent automatically."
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
      setError(cause instanceof Error ? cause.message : "Test invalidated.");
    }
  }
  function record() {
    const run = current.current,
      active = pending.current;
    if (!run || !active || active.acknowledgeMs === undefined || active.outputMs === undefined || error) return;
    const sample: QualificationSample = {
      variant: active.variant,
      reference: active.reference,
      scannedReference: scanned.trim(),
      acknowledgeMs: active.acknowledgeMs,
      outputMs: active.outputMs,
      qualityConfirmed: quality,
    };
    try {
      assertCurrent(run);
      if (!validQualificationSample(sample))
        throw new Error("Scan the correct test barcode, verify the output and complete the trial within two minutes.");
      run.samples.push(sample);
      setSamples([...run.samples]);
      pending.current = null;
      setTrial(null);
      setScanned("");
      setQuality(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Test invalidated.");
    }
  }
  function enable() {
    const run = current.current;
    if (!run || error) return;
    try {
      assertCurrent(run);
      const record: import("@/lib/qzPrinterQualification").PrinterQualification = {
        format,
        printer: run.printer,
        qualifiedAt: Date.now(),
        samples: [...run.samples],
      };
      enableQualifiedPrinter(record);
      setSaved(record);
      release();
      toast({
        title: title + " enabled",
        description: "Qualified for this browser and selected printer. Manual fallback remains available.",
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Cannot save qualification.");
    }
  }
  const comparison = evaluatePrinterQualification(samples);
  const previous = saved && evaluatePrinterQualification(saved.samples);
  const verified = trial && trial.acknowledgeMs !== undefined && trial.outputMs !== undefined;
  const inflight = trial && trial.acknowledgeMs === undefined && !error;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Label>
        {title}
        {saved ? " — enabled" : ""}
      </Label>
      <p className="text-xs text-muted-foreground">
        {sticker
          ? "Only use with ZPL-compatible 12 dots/mm (300-DPI class) printers and 3 × 1.97 inch stock. Other printers keep using PDF."
          : "Vector barcode with the original 300-DPI artwork and text. Unsupported labels keep using standard PDF."}
      </p>
      {!session && !initializing && (
        <>
          {previous && (
            <p className="text-sm">
              Last qualified: standard {(previous.standardMs / 1000).toFixed(2)}s → accelerated{" "}
              {(previous.acceleratedMs / 1000).toFixed(2)}s (operator-measured).
            </p>
          )}
          {sticker && (
            <label className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                disabled={busy}
                checked={compatible}
                onChange={(e) => setCompatible(e.target.checked)}
              />
              I confirmed this printer supports ZPL at 12 dots/mm with the correct stock.
            </label>
          )}
          <p className="text-xs text-muted-foreground">
            Warm up using the standard test above. Keep this PC and printer idle; compare four test labels and scan each
            one. No stock records are created.
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !credential || !printer || !other || printer === other || (sticker && !compatible)}
            onClick={voidAsync(start)}
          >
            {saved ? "Retest speed and quality" : "Compare print speed and quality"}
          </Button>
          {saved && (
            <Button size="sm" variant="outline" disabled={busy} onClick={disable}>
              Use standard PDF
            </Button>
          )}
        </>
      )}
      {initializing && <p className="text-sm">Preparing the comparison…</p>}
      {session && (
        <>
          <p className="text-sm">
            {samples.length} of {QUALIFICATION_ORDER.length} tests verified.{" "}
            {session.design === NO_LABEL_BRANDING ? "No logo configured." : "Using current company artwork."}
          </p>
          {samples.map((s) => (
            <p key={s.reference} className="text-xs">
              {s.variant === "standard" ? "Standard" : "Accelerated"}: {(s.outputMs / 1000).toFixed(2)}s physical /{" "}
              {(s.acknowledgeMs / 1000).toFixed(2)}s QZ accepted
            </p>
          ))}
          {!trial && !comparison && !error && (
            <Button size="sm" onClick={voidAsync(sendTest)}>
              Print {QUALIFICATION_ORDER[samples.length]} test
            </Button>
          )}
          {trial && !error && (
            <>
              <p className="text-xs">
                Test {trial.reference}. Press the button as soon as the whole label has physically exited the printer,
                not when QZ accepts it.
              </p>
              <Button size="sm" disabled={!trial.submitted || trial.outputMs !== undefined} onClick={markOutput}>
                {trial.outputMs === undefined ? "Label finished printing" : "Physical time recorded"}
              </Button>
              {trial.acknowledgeMs === undefined && (
                <p className="text-xs text-muted-foreground">Waiting for QZ acceptance…</p>
              )}
              {verified && (
                <>
                  <Label htmlFor={format + "-qualification-scan"}>Scan the printed test barcode</Label>
                  <Input
                    id={format + "-qualification-scan"}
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
                    {sticker ? " in monochrome." : " and priority color is correct."}
                  </label>
                  <Button size="sm" disabled={!quality || scanned.trim() !== trial.reference} onClick={record}>
                    Verify this test
                  </Button>
                </>
              )}
            </>
          )}
          {comparison && (
            <div className="space-y-2">
              <p className="text-sm">
                Average physical time: standard {(comparison.standardMs / 1000).toFixed(2)}s; accelerated{" "}
                {(comparison.acceleratedMs / 1000).toFixed(2)}s.
              </p>
              <p className="text-xs">
                {comparison.faster
                  ? "Both accelerated trials were faster, and the gain exceeds the timing margin."
                  : "No consistent speed gain. Keep standard PDF enabled."}
              </p>
              {comparison.faster && (
                <Button size="sm" disabled={!!error} onClick={enable}>
                  Enable faster printing
                </Button>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error} <ErrorHelpButton />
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
