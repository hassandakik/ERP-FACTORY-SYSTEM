export type QualificationFormat = "A4" | "sticker";
export type QualificationVariant = "standard" | "accelerated";
export type QualificationSample = {
  variant: QualificationVariant;
  reference: string;
  scannedReference: string;
  acknowledgeMs: number;
  outputMs: number;
  qualityConfirmed: boolean;
};

// Opposite order for the two pairs helps avoid favoring the warm printer.
export const QUALIFICATION_ORDER: readonly QualificationVariant[] = ["standard", "accelerated", "accelerated", "standard"];
const MAX_TRIAL_MS = 120_000;
const MIN_GAIN_MS = 200;
const MIN_GAIN_RATIO = .05;

export function validQualificationSample(sample: QualificationSample): boolean {
  return !!sample && typeof sample.reference === "string" &&
    /^TEST-\d{6}$/.test(sample.reference) && sample.scannedReference === sample.reference &&
    sample.qualityConfirmed === true && (sample.variant === "standard" || sample.variant === "accelerated") &&
    [sample.acknowledgeMs, sample.outputMs].every(ms => Number.isFinite(ms) && ms > 0 && ms <= MAX_TRIAL_MS);
}

export function evaluatePrinterQualification(samples: readonly QualificationSample[]) {
  if (samples.length !== QUALIFICATION_ORDER.length ||
      samples.some((sample, index) => !validQualificationSample(sample) || sample.variant !== QUALIFICATION_ORDER[index]) ||
      new Set(samples.map(sample => sample.reference)).size !== samples.length) return null;
  const standard = (samples[0].outputMs + samples[3].outputMs) / 2;
  const accelerated = (samples[1].outputMs + samples[2].outputMs) / 2;
  const gainMs = standard - accelerated;
  const gainPercent = gainMs / standard * 100;
  // Don't select a format based on a small difference or a single lucky trial.
  const faster = samples[1].outputMs < samples[0].outputMs &&
    samples[2].outputMs < samples[3].outputMs &&
    gainMs >= Math.max(MIN_GAIN_MS, standard * MIN_GAIN_RATIO);
  return { standardMs: standard, acceleratedMs: accelerated, gainMs, gainPercent, faster };
}

export type PrinterQualification = {
  format: QualificationFormat;
  printer: string;
  qualifiedAt: number;
  samples: QualificationSample[];
};
