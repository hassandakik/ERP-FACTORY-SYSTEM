import {
  evaluatePrinterQualification,
  type PrinterQualification,
  type QualificationFormat,
} from "./qzPrinterQualification";

const SETTING_KEY = "LABEL_NATIVE_STICKER_ZPL_12DPMM";
const A4_SETTING_KEY = "LABEL_HYBRID_A4_PRINTER";
const qualificationKey = (format: QualificationFormat) => "LABEL_QZ_QUALIFICATION_V1_" + format;

export function getNativeStickerPrinter(): string {
  const printer = localStorage.getItem(SETTING_KEY) ?? "";
  return printer && readPrinterQualification("sticker", printer) ? printer : "";
}
export function setNativeStickerPrinter(printer: string): void {
  if (printer) localStorage.setItem(SETTING_KEY, printer);
  else {
    localStorage.removeItem(SETTING_KEY);
    localStorage.removeItem(qualificationKey("sticker"));
  }
}
export function getHybridA4Printer(): string {
  const printer = localStorage.getItem(A4_SETTING_KEY) ?? "";
  return printer && readPrinterQualification("A4", printer) ? printer : "";
}
export function setHybridA4Printer(printer: string): void {
  if (printer) localStorage.setItem(A4_SETTING_KEY, printer);
  else {
    localStorage.removeItem(A4_SETTING_KEY);
    localStorage.removeItem(qualificationKey("A4"));
  }
}

export function readPrinterQualification(format: QualificationFormat, printer: string): PrinterQualification | null {
  try {
    const value = JSON.parse(localStorage.getItem(qualificationKey(format)) ?? "null") as PrinterQualification | null;
    if (
      !value ||
      value.format !== format ||
      value.printer !== printer ||
      !Number.isFinite(value.qualifiedAt) ||
      !Array.isArray(value.samples) ||
      !evaluatePrinterQualification(value.samples)?.faster
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

/** Called only after the authorized setup UI checks the current printer assignment. */
export function enableQualifiedPrinter(record: PrinterQualification): void {
  if (!record.printer || !Number.isFinite(record.qualifiedAt) || !evaluatePrinterQualification(record.samples)?.faster)
    throw new Error("Complete the physical comparison and barcode checks first.");
  localStorage.setItem(qualificationKey(record.format), JSON.stringify(record));
  try {
    if (record.format === "A4") setHybridA4Printer(record.printer);
    else setNativeStickerPrinter(record.printer);
  } catch (error) {
    localStorage.removeItem(qualificationKey(record.format));
    throw error;
  }
}
