// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeBaleLabelPair, writeBaleLabelWindow } from "./baleLabelPrintWindow";
import * as textFit from "./baleLabelTextFit";
import * as labelHelpers from "./labelHtmlHelpers";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

const harness = {
  palette: vi.spyOn(labelHelpers, "ensureLabelDesignSlotsForPrint").mockResolvedValue(),
  fit: vi.spyOn(textFit, "fitBaleLabelText").mockReturnValue(),
};

function printTarget() {
  const doc = document.implementation.createHTMLDocument();
  const target = {
    document: doc,
    closed: false,
    focus: vi.fn(),
    print: vi.fn(),
  };
  // What the print code uses of a window, read from the recorded fake.
  const win = new Proxy<Window>(window, { get: (_window, key) => Reflect.get(target, key) });
  return { doc, target, win };
}
function image(doc: Document, barcode = false) {
  const img = doc.createElement("img");
  if (barcode) img.setAttribute("data-print-barcode", "");
  Object.defineProperty(img, "complete", { configurable: true, value: false });
  Object.defineProperty(img, "naturalWidth", { configurable: true, value: 0 });
  doc.body.append(img);
  return img;
}
function loaded(img: HTMLImageElement) {
  Object.defineProperty(img, "naturalWidth", { configurable: true, value: 100 });
  img.dispatchEvent(new Event("load"));
}
function renderWithImages(doc: Document) {
  const logo = image(doc);
  const barcode = image(doc, true);
  vi.spyOn(doc, "write").mockImplementation(() => undefined);
  vi.spyOn(doc, "close").mockImplementation(() => undefined);
  return { logo, barcode };
}

beforeEach(() => {
  vi.clearAllMocks();
  setLabelBannerCompanyScope(5, 1, false);
});

describe("actual branded-label print window", () => {
  it("waits for both artwork and barcode before fitting the text and printing", async () => {
    const { doc, target, win } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    writeBaleLabelWindow(win, () => "LABEL");
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalledWith("LABEL"));
    expect(target.print).not.toHaveBeenCalled();
    loaded(logo);
    expect(target.print).not.toHaveBeenCalled();
    loaded(barcode);
    await vi.waitFor(() => expect(target.print).toHaveBeenCalledOnce());
    expect(harness.fit).toHaveBeenCalledWith(doc);
  });

  it("cancels on a missing barcode rather than printing an unusable sticker", async () => {
    const { doc, target, win } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const error = vi.fn();
    writeBaleLabelWindow(win, () => "LABEL", error);
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalled());
    loaded(logo);
    barcode.dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("barcode")));
    expect(target.print).not.toHaveBeenCalled();
  });

  it("offers a separate sticker in the paper tab when the second popup is blocked", async () => {
    const { doc, target, win } = printTarget();
    vi.spyOn(doc, "write").mockImplementation((...html) => {
      const parsed = new DOMParser().parseFromString(html.join(""), "text/html");
      doc.body.innerHTML = parsed.body.innerHTML;
    });
    Object.defineProperty(doc, "open", { value: () => doc });
    vi.spyOn(doc, "close").mockImplementation(() => undefined);
    writeBaleLabelPair(
      win,
      null,
      () => "<html><body>Paper job</body></html>",
      () => "<html><body>Sticker job</body></html>"
    );
    await vi.waitFor(() => expect(target.print).toHaveBeenCalledOnce());
    const stickerControl = Array.from(doc.querySelectorAll("button")).find(
      (button) => button.textContent === "Print separate sticker"
    );
    expect(stickerControl).toBeDefined();
    stickerControl?.click();
    await vi.waitFor(() => expect(doc.body.textContent).toContain("Sticker job"));
    await vi.waitFor(() => expect(target.print).toHaveBeenCalledTimes(2));
    expect(doc.body.textContent).not.toContain("Paper job");
  });

  it("does not print when a popup closes after loading a document", async () => {
    const { doc, target, win } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const error = vi.fn();
    writeBaleLabelWindow(win, () => "LABEL", error);
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalled());
    target.closed = true;
    loaded(logo);
    loaded(barcode);
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("print window")));
    expect(target.print).not.toHaveBeenCalled();
  });

  it("does not render after a company switch during metadata loading", async () => {
    const { target, win } = printTarget();
    let finish!: () => void;
    harness.palette.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    const render = vi.fn(() => "LABEL");
    const error = vi.fn();
    writeBaleLabelWindow(win, render, error);
    setLabelBannerCompanyScope(6, 2, false);
    finish();
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("Company")));
    expect(render).not.toHaveBeenCalled();
    expect(target.print).not.toHaveBeenCalled();
  });
});
