const SETTING_KEY = "LABEL_NATIVE_STICKER_ZPL_12DPMM";
const A4_SETTING_KEY = "LABEL_HYBRID_A4_PRINTER";

export function getNativeStickerPrinter(): string {
  return localStorage.getItem(SETTING_KEY) ?? "";
}
export function setNativeStickerPrinter(printer: string): void {
  if (printer) localStorage.setItem(SETTING_KEY, printer);
  else localStorage.removeItem(SETTING_KEY);
}
export function getHybridA4Printer(): string {
  return localStorage.getItem(A4_SETTING_KEY) ?? "";
}
export function setHybridA4Printer(printer: string): void {
  if (printer) localStorage.setItem(A4_SETTING_KEY, printer);
  else localStorage.removeItem(A4_SETTING_KEY);
}

