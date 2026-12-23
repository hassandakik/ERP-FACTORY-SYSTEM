import { afterEach, describe, expect, it, vi } from "vitest";
import { setPaperFormatSetting } from "@/components/LabelPrintSettings";
import type { LabelData } from "@/lib/labelHtml";
import { openLabelPrintWindows, paperLabelsHtml, printWhenImagesLoad } from "./labelPrintWindows";

const label: LabelData = {
  referenceNumber: "REF-9",
  articleCode: "HMD-101",
  pieces: 1,
  approxWeightKg: "45",
  productName: "LADY DRESS",
};

/** A real child window whose print button is recorded. */
function frameWindow(html = "") {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const target = frame.contentWindow;
  if (!target) throw new Error("no frame window");
  target.document.body.innerHTML = html;
  const print = vi.fn<() => void>();
  target.print = print;
  return { target, print };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.replaceChildren();
});

describe("label print windows", () => {
  it("prints straight away when the sheet has no images", () => {
    vi.useFakeTimers();
    const { target, print } = frameWindow();
    printWhenImagesLoad(target, 200);
    vi.advanceTimersByTime(199);
    expect(print).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("waits for every image to load or fail, then prints once", () => {
    vi.useFakeTimers();
    const { target, print } = frameWindow("<img><img><img>");
    const [done, slow, broken] = Array.from(target.document.images);
    Object.defineProperty(done, "complete", { value: true });
    Object.defineProperty(slow, "complete", { value: false });
    Object.defineProperty(broken, "complete", { value: false });
    printWhenImagesLoad(target, 300);
    slow.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(1000);
    expect(print).not.toHaveBeenCalled();
    broken.dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(1000);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("uses the chosen paper size for the full-size sheet", () => {
    const a4 = paperLabelsHtml([label]);
    setPaperFormatSetting("A5");
    const a5 = paperLabelsHtml([label]);
    expect(a4).toContain("REF-9");
    expect(a5).toContain("REF-9");
    expect(a5).not.toBe(a4);
  });

  it("prints both sheets, and says when the browser blocked them", () => {
    vi.useFakeTimers();
    const windows = [frameWindow(), frameWindow()];
    const written = windows.map(({ target }) => vi.spyOn(target.document, "write").mockImplementation(() => undefined));
    const open = vi.spyOn(window, "open");
    windows.forEach(({ target }) => open.mockReturnValueOnce(target));
    expect(openLabelPrintWindows([label])).toBe(true);
    vi.advanceTimersByTime(1000);
    windows.forEach(({ print }) => expect(print).toHaveBeenCalledTimes(1));
    written.forEach((write) => expect(String(write.mock.calls[0][0])).toContain("REF-9"));

    open.mockReturnValue(null);
    expect(openLabelPrintWindows([label])).toBe(false);
  });
});
