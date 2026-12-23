/** A phone camera whose browser reads barcodes: `codes.push("…")` is what it sees next. */
import { onTestFinished, vi } from "vitest";

export function fakeCamera(): string[] {
  const codes: string[] = [];
  class NativeBarcodeDetector {
    static getSupportedFormats = async () => ["code_128", "ean_13", "qr_code"];
    detect = async () => {
      const rawValue = codes.shift();
      return rawValue ? [{ rawValue }] : [];
    };
  }
  vi.stubGlobal("BarcodeDetector", NativeBarcodeDetector);
  const stream = { getTracks: () => [{ stop: () => undefined }], getVideoTracks: () => [] };
  const define = (target: object, name: string, descriptor: PropertyDescriptor) => {
    const before = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { configurable: true, ...descriptor });
    onTestFinished(() => {
      if (before) Object.defineProperty(target, name, before);
      else Reflect.deleteProperty(target, name);
    });
  };
  define(navigator, "mediaDevices", { value: { getUserMedia: async () => stream } });
  define(HTMLMediaElement.prototype, "play", { value: async () => undefined });
  define(HTMLMediaElement.prototype, "readyState", { get: () => 2 });
  define(HTMLMediaElement.prototype, "srcObject", { value: null, writable: true });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return codes;
}
