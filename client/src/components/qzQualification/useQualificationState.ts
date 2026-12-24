import { useEffect, useRef, useState } from "react";
import {
  getHybridA4Printer,
  getNativeStickerPrinter,
  readPrinterQualification,
  setHybridA4Printer,
  setNativeStickerPrinter,
} from "@/lib/baleLabelFastPrintSettings";
import type { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import type { QualificationFormat, QualificationSample, QualificationVariant } from "@/lib/qzPrinterQualification";

export type Session = {
  scope: ReturnType<typeof labelBannerCompanyScope>;
  printer: string;
  other: string;
  design: string;
  seed: number;
  samples: QualificationSample[];
};
export type Trial = {
  variant: QualificationVariant;
  reference: string;
  started: number;
  submitted: boolean;
  acknowledgeMs?: number;
  outputMs?: number;
};
export type QualificationProps = {
  format: QualificationFormat;
  printer: string;
  other: string;
  credential: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
};

/** What the operator confirms by hand: a compatible printer, the scanned barcode and the print quality. */
function useOperatorInput() {
  const [compatible, setCompatible] = useState(false);
  const [scanned, setScanned] = useState("");
  const [quality, setQuality] = useState(false);
  return { compatible, setCompatible, scanned, setScanned, quality, setQuality };
}

function savedQualification(format: QualificationFormat, printer: string) {
  const enabled = format === "sticker" ? getNativeStickerPrinter() : getHybridA4Printer();
  return enabled === printer ? readPrinterQualification(format, printer) : null;
}

/** What one printer comparison holds: the run and label in progress, and what the operator entered. */
export function useQualificationState(props: QualificationProps) {
  const { format, printer, setBusy } = props;
  const [saved, setSaved] = useState(() => savedQualification(format, printer));
  const input = useOperatorInput();
  const [initializing, setInitializing] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [samples, setSamples] = useState<QualificationSample[]>([]);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [error, setError] = useState("");
  const ownership = useRef(false);
  const current = useRef<Session | null>(null);
  const pending = useRef<Trial | null>(null);
  const sticker = format === "sticker";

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
    input.setScanned("");
    input.setQuality(false);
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

  function updateTrial(next: Trial) {
    pending.current = next;
    setTrial(next);
  }
  return {
    ...props,
    ...input,
    sticker,
    saved,
    setSaved,
    initializing,
    setInitializing,
    session,
    setSession,
    samples,
    setSamples,
    trial,
    setTrial,
    error,
    setError,
    ownership,
    current,
    pending,
    disable,
    release,
    updateTrial,
  };
}
export type Qualification = ReturnType<typeof useQualificationState>;
