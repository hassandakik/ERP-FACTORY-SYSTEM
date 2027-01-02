import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/baleLabelPrinterRouting", () => ({ routeBaleLabelJobs: vi.fn() }));
vi.mock("@/lib/zebraPrint", () => ({ isZebraMode: () => false, printRawZpl: vi.fn() }));
import { pendingStickerHtml, pendingStickerZpl } from "./printPendingBales";

describe("pending barcode sticker", () => {
  it("outputs one sticker and one scannable FIN barcode per bale with no paper sheets", () => {
    const details = {
      productId: 1,
      productName: "CCR <WHITE> & 40KG",
      articleCode: "ABC",
      weightKg: "40",
      finalizedBy: 21,
      workerName: "علي <حسن> & Ali",
      productionPositionId: null,
      logoId: null,
      mixBatchId: null,
    };
    const doc = new DOMParser().parseFromString(
      pendingStickerHtml([
        { referenceNumber: "FIN000001", details },
        { referenceNumber: "FIN000002", details },
      ]),
      "text/html"
    );
    expect(doc.querySelectorAll(".sticker-page")).toHaveLength(2);
    expect(doc.querySelectorAll(".article-row,.metadata,.brand-panel")).toHaveLength(0);
    expect(doc.querySelectorAll("[data-fit-text]")).toHaveLength(6);
    expect(doc.querySelectorAll("[data-print-barcode]")).toHaveLength(2);
    expect(doc.querySelectorAll(".a4-page,.a5-page1,.a5-page2")).toHaveLength(0);
    expect([...doc.querySelectorAll(".reference-number")].map((node) => node.textContent)).toEqual([
      "FIN000001",
      "FIN000002",
    ]);
    expect(doc.querySelector(".reference")?.textContent).toBe("FIN000001");
    expect(doc.querySelector(".product-name")?.textContent).toBe("CCR <WHITE> & 40KG");
    expect(doc.querySelector(".pending-worker-name")?.textContent).toBe("علي <حسن> & Ali");
    expect(doc.querySelector(".product-name")?.getAttribute("dir")).toBe("auto");
    const raw = pendingStickerZpl({ referenceNumber: "FIN000001", details: { ...details, workerName: "Ali ^XZ" } });
    expect(raw).toContain("_41_6c_69_20_5e_58_5a");
    expect(raw).toContain("_43_43_52_20_3c_57_48_49_54_45");
    expect(raw.match(/\^BCN/g)).toHaveLength(1);
    expect(raw.match(/\^XZ/g)).toHaveLength(1);
  });
});
