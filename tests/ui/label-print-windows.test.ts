import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setPaperFormatSetting } from "@/components/LabelPrintSettings";
import type { LabelData } from "@/lib/labelHtml";
import { printLabelSheets } from "@/lib/labelPrintWindows";
import { stubFetchRoutes } from "./pageMocks";
import { capturePrints } from "./factory/downloads";

const label: LabelData = {
  referenceNumber: "REF-9",
  articleCode: "HMD-101",
  pieces: 1,
  approxWeightKg: "45",
  productName: "LADY DRESS",
};

beforeEach(() => stubFetchRoutes({ "/api/factory/label-design-colors": [] }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.replaceChildren();
});

describe("label print windows", () => {
  it.each(["A4", "A5"] as const)("fills the %s sheet and the sticker sheet", async (paper) => {
    setPaperFormatSetting(paper);
    const pages = capturePrints();
    printLabelSheets([label], undefined, { toast: vi.fn() });
    await vi.waitFor(() => expect(pages).toHaveLength(2));
    expect(pages[0]).toContain(`${paper} Bale Labels`);
    expect(pages[1]).toContain("Sticker Labels");
    pages.forEach((page) => expect(page).toContain("REF-9"));
  });

  it("says when the browser blocked both windows", () => {
    capturePrints(true);
    const toast = vi.fn();
    printLabelSheets([label], undefined, { toast });
    expect(toast.mock.calls[0][0]).toMatchObject({ title: "Print popups blocked", variant: "destructive" });
  });

  it("closes the windows opened earlier when there is nothing to print", () => {
    const pages = capturePrints();
    const a4 = window.open("");
    const close = vi.fn();
    if (a4) a4.close = close;
    printLabelSheets([], undefined, { preOpened: { a4, sticker: null }, toast: vi.fn() });
    expect(close).toHaveBeenCalledTimes(1);
    expect(pages).toEqual([]);
  });
});
