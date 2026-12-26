/** One comparison of the standard and accelerated label formats on an assigned QZ printer. */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/hooks/use-toast";
import { currentVersionedLabelBanners, ensureLabelDesignSlotsForPrint } from "@/lib/labelHtmlHelpers";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { getAssignedPrinter, isDualPrinterMode, validateDualPrinters } from "@/lib/zebraPrint";
import {
  enableQualifiedPrinter,
  getHybridA4Printer,
  getNativeStickerPrinter,
  readPrinterQualification,
  setHybridA4Printer,
  setNativeStickerPrinter,
} from "@/lib/baleLabelFastPrintSettings";
import {
  type PrinterQualification,
  type QualificationFormat,
  type QualificationSample,
} from "@/lib/qzPrinterQualification";

import { messageOf, useQualificationTrial } from "./useQualificationTrial";
import { printingText as text, printingCatalog, printingText } from "@/i18n/catalog/printing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

export type Session = {
  scope: ReturnType<typeof labelBannerCompanyScope>;
  printer: string;
  other: string;
  design: string;
  seed: number;
  samples: QualificationSample[];
};
export type QualificationProps = {
  format: QualificationFormat;
  printer: string;
  other: string;
  credential: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
};

/** An even pick from 100000 to 999995. A draw above the range is drawn again (`%` would favour low numbers). */
function newSeed(): number {
  const draw = new Uint32Array(1);
  let offset: number;
  do {
    offset = crypto.getRandomValues(draw)[0] & 0xfffff;
  } while (offset >= 899996);
  return 100000 + offset;
}

function newSession(printer: string, other: string): Session {
  const scope = labelBannerCompanyScope();
  if (scope.transitioning || scope.companyId === null) throw new Error("Select a company first.");
  return {
    scope,
    printer,
    other,
    design: NO_LABEL_BRANDING,
    seed: newSeed(),
    samples: [],
  };
}

const companyChangedSince = (scope: Session["scope"]) =>
  scope !== labelBannerCompanyScope() || scope.transitioning || scope.companyId === null;

/** Throws unless this is still the open comparison, for the same company and the same two printers. */
function assertSameWorkstation(run: Session, open: Session | null, sticker: boolean): void {
  if (
    open !== run ||
    companyChangedSince(run.scope) ||
    !isDualPrinterMode() ||
    run.printer === run.other ||
    getAssignedPrinter(sticker ? "sticker" : "paper") !== run.printer ||
    getAssignedPrinter(sticker ? "paper" : "sticker") !== run.other
  )
    throw new Error("Company or printer assignment changed. Start a new comparison.");
}

const notifyCannotStart = (cause: unknown) =>
  toast({
    title: text("printing.printerQualificationCouldNot"),
    description: messageOf(cause, printingText("printing.checkQzTrayAnd")),
    variant: "destructive",
  });

/** The printer this workstation already qualified, if any, and turning the fast path on or off for it. */
function useSavedQualification(format: QualificationProps["format"], printer: string) {
  const sticker = format === "sticker";
  const [saved, setSaved] = useState(() =>
    (sticker ? getNativeStickerPrinter() : getHybridA4Printer()) === printer
      ? readPrinterQualification(format, printer)
      : null
  );
  function disable() {
    if (sticker) setNativeStickerPrinter("");
    else setHybridA4Printer("");
    setSaved(null);
  }
  function enableAfter(run: Session) {
    const record: PrinterQualification = {
      format,
      printer: run.printer,
      qualifiedAt: Date.now(),
      samples: [...run.samples],
    };
    enableQualifiedPrinter(record);
    setSaved(record);
  }
  return { saved, disable, enableAfter };
}

/** One comparison run. While it is open, the other printer controls stay blocked. */
function useComparison(sticker: boolean, setBusy: QualificationProps["setBusy"]) {
  const [initializing, setInitializing] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [samples, setSamples] = useState<QualificationSample[]>([]);
  const [error, setError] = useState("");
  const ownership = useRef(false);
  const current = useRef<Session | null>(null);
  const assertCurrent = (run: Session) => assertSameWorkstation(run, current.current, sticker);
  /** Closes the comparison and lets the other printer controls work again. */
  const giveUpPrinter = useCallback(() => {
    current.current = null;
    if (ownership.current) setBusy(false);
    ownership.current = false;
  }, [setBusy]);
  function close() {
    setSession(null);
    setSamples([]);
    setError("");
    setInitializing(false);
    giveUpPrinter();
  }
  async function open(newRun: () => Session, release: () => void) {
    if (ownership.current || !isDualPrinterMode()) return;
    ownership.current = true;
    setBusy(true);
    setInitializing(true);
    try {
      const run = newRun();
      current.current = run;
      // Warm the signed connection and load the same artwork for both formats.
      await validateDualPrinters([run.printer, run.other]);
      await ensureLabelDesignSlotsForPrint();
      assertCurrent(run);
      run.design = currentVersionedLabelBanners()[0]?.slug ?? NO_LABEL_BRANDING;
      setSamples([]);
      setSession(run);
      setError("");
    } catch (cause) {
      if (ownership.current) {
        release();
        notifyCannotStart(cause);
      }
    } finally {
      if (ownership.current) setInitializing(false);
    }
  }
  return {
    shown: { error, initializing, samples, session },
    current,
    assertCurrent,
    close,
    giveUpPrinter,
    open,
    setError,
    setSamples,
  };
}

export function usePrinterQualification({ format, printer, other, credential, busy, setBusy }: QualificationProps) {
  const { t } = useModuleTranslation(printingCatalog);
  const [compatible, setCompatible] = useState(false);
  const sticker = format === "sticker";
  const { saved, disable, enableAfter } = useSavedQualification(format, printer);
  const { shown, current, assertCurrent, close, giveUpPrinter, open, setError, setSamples } = useComparison(
    sticker,
    setBusy
  );
  const { clearTrial, forgetTrial, ...trialSteps } = useQualificationTrial({
    format,
    current,
    assertCurrent,
    error: shown.error,
    setError,
    onVerified: setSamples,
  });
  const title = sticker ? t("printing.nativeThermalZpl") : t("printing.acceleratedA4Pdf");
  const canCompare = !busy && credential && !!printer && !!other && printer !== other && (!sticker || compatible);

  function release() {
    clearTrial();
    close();
  }
  useEffect(
    () => () => {
      forgetTrial();
      giveUpPrinter();
    },
    [forgetTrial, giveUpPrinter]
  );

  async function start() {
    if (!canCompare) return;
    await open(() => {
      disable();
      return newSession(printer, other);
    }, release);
  }

  function enable() {
    const run = current.current;
    if (!run || shown.error) return;
    try {
      assertCurrent(run);
      enableAfter(run);
      release();
      toast({ title: text("printing.titleEnabled", { title }), description: text("printing.qualifiedForThisBrowser") });
    } catch (cause) {
      setError(messageOf(cause, printingText("printing.cannotSaveQualification")));
    }
  }
  return {
    ...trialSteps,
    ...shown,
    canCompare,
    compatible,
    disable,
    enable,
    release,
    saved,
    setCompatible,
    start,
    title,
  };
}

export type PrinterQualificationModel = ReturnType<typeof usePrinterQualification>;
