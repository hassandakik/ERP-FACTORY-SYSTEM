// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { QUALIFICATION_ORDER, evaluatePrinterQualification, validQualificationSample, type QualificationSample } from "./qzPrinterQualification";
import { enableQualifiedPrinter, getNativeStickerPrinter, getHybridA4Printer, readPrinterQualification, setNativeStickerPrinter, setHybridA4Printer } from "./baleLabelFastPrintSettings";

const samples = (times = [2000, 1200, 1300, 2100]): QualificationSample[] =>
  QUALIFICATION_ORDER.map((variant, i) => ({
    variant, reference: "TEST-12345" + i, scannedReference: "TEST-12345" + i, qualityConfirmed: true,
    acknowledgeMs: 250, outputMs: times[i],
  }));

beforeEach(() => localStorage.clear());
describe("physical printer qualification", () => {
  it("requires alternating valid trials with different scanned test references", () => {
    expect(evaluatePrinterQualification(samples())?.faster).toBe(true);
    expect(evaluatePrinterQualification(samples().slice(0, 3))).toBeNull();
    const wrongScan = samples(); wrongScan[0].scannedReference = wrongScan[1].reference;
    expect(evaluatePrinterQualification(wrongScan)).toBeNull();
    const wrongOrder = samples(); [wrongOrder[0], wrongOrder[1]] = [wrongOrder[1], wrongOrder[0]];
    expect(evaluatePrinterQualification(wrongOrder)).toBeNull();
    const repeated = samples(); repeated[1].reference = repeated[0].reference; repeated[1].scannedReference = repeated[0].reference;
    expect(evaluatePrinterQualification(repeated)).toBeNull();
    const clipped = samples(); clipped[0].qualityConfirmed = false;
    expect(evaluatePrinterQualification(clipped)).toBeNull();
  });
  it("compares physical output, not QZ acknowledgement, and requires a consistent meaningful improvement", () => {
    expect(evaluatePrinterQualification(samples([2000,1900,1900,2000]))?.faster).toBe(false);
    expect(evaluatePrinterQualification(samples([2000,1000,2300,2000]))?.faster).toBe(false);
    expect(evaluatePrinterQualification(samples([2000,2100,2100,2000]))?.faster).toBe(false);
    const fastAckSlowPaper = samples([2000,2300,2400,2000]);
    fastAckSlowPaper[1].acknowledgeMs = 1; fastAckSlowPaper[2].acknowledgeMs = 1;
    expect(evaluatePrinterQualification(fastAckSlowPaper)?.faster).toBe(false);
    expect(validQualificationSample({ ...samples()[0], outputMs: 120001 })).toBe(false);
    expect(validQualificationSample({ ...samples()[0], acknowledgeMs: NaN })).toBe(false);
  });
  it("only enables the exact qualified format and printer and clears evidence on reset", () => {
    setNativeStickerPrinter("Zebra");
    expect(getNativeStickerPrinter()).toBe("");
    expect(() => enableQualifiedPrinter({ format: "sticker", printer: "Zebra", qualifiedAt: 1, samples: samples([1000,2000,2000,1000]) })).toThrow();
    enableQualifiedPrinter({ format: "sticker", printer: "Zebra", qualifiedAt: 1, samples: samples() });
    expect(getNativeStickerPrinter()).toBe("Zebra");
    expect(readPrinterQualification("sticker", "Wrong")).toBeNull();
    expect(getHybridA4Printer()).toBe("");
    enableQualifiedPrinter({ format: "A4", printer: "HP", qualifiedAt: 2, samples: samples() });
    expect(getHybridA4Printer()).toBe("HP");
    setNativeStickerPrinter("");
    expect(readPrinterQualification("sticker", "Zebra")).toBeNull();
    expect(getHybridA4Printer()).toBe("HP");
    setHybridA4Printer("");
    expect(readPrinterQualification("A4", "HP")).toBeNull();
  });
});
