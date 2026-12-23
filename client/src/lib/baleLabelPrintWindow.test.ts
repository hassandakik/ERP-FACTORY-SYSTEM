// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeBaleLabelPair, writeBaleLabelWindow } from "./baleLabelPrintWindow";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

/** The company's colour list, read again before every print. */
const palette = vi.fn<() => Promise<Response>>();

function printTarget() {
  const doc = document.implementation.createHTMLDocument();
  const events = new EventTarget();
  const win: Window = Object.create(window, {
    document: { value: doc },
    closed: { value: false, writable: true },
    focus: { value: vi.fn() },
    print: { value: vi.fn() },
    addEventListener: { value: events.addEventListener.bind(events) },
    removeEventListener: { value: events.removeEventListener.bind(events) },
  });
  return { doc, win };
}
/** A label field whose text only fits once its type is at most 10px. */
function oversizedField(doc: Document) {
  Object.defineProperty(doc, "defaultView", { configurable: true, value: window });
  const label = doc.createElement("div");
  label.className = "branded-label";
  const field = doc.createElement("div");
  field.setAttribute("data-fit-text", "");
  field.style.fontSize = "20px";
  const text = doc.createElement("span");
  const size = (element: HTMLElement, name: string, get: () => number) =>
    Object.defineProperty(element, name, { configurable: true, get });
  size(label, "clientWidth", () => 100);
  size(field, "clientWidth", () => 50);
  size(field, "clientHeight", () => 12);
  size(text, "scrollHeight", () => (parseFloat(field.style.fontSize || "20") > 10 ? 24 : 12));
  field.append(text);
  label.append(field);
  doc.body.append(label);
  return field;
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
  palette.mockReset().mockImplementation(async () => Response.json([]));
  vi.stubGlobal("fetch", palette);
  setLabelBannerCompanyScope(5, 1, false);
});

afterEach(() => vi.unstubAllGlobals());

describe("actual branded-label print window", () => {
  it("waits for both artwork and barcode before fitting the text and printing", async () => {
    const { doc, win } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const field = oversizedField(doc);
    let sizeWhenPrinted = 0;
    vi.mocked(win.print).mockImplementation(() => {
      sizeWhenPrinted = parseFloat(field.style.fontSize);
    });
    writeBaleLabelWindow(win, () => "LABEL");
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalledWith("LABEL"));
    expect(win.print).not.toHaveBeenCalled();
    loaded(logo);
    expect(win.print).not.toHaveBeenCalled();
    loaded(barcode);
    await vi.waitFor(() => expect(win.print).toHaveBeenCalledOnce());
    expect(sizeWhenPrinted).toBeGreaterThan(0);
    expect(sizeWhenPrinted).toBeLessThanOrEqual(10);
  });

  it("cancels on a missing barcode rather than printing an unusable sticker", async () => {
    const { doc, win } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const error = vi.fn();
    writeBaleLabelWindow(win, () => "LABEL", error);
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalled());
    loaded(logo);
    barcode.dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("barcode")));
    expect(win.print).not.toHaveBeenCalled();
  });

  it("offers a separate sticker in the paper tab when the second popup is blocked", async () => {
    const { doc, win } = printTarget();
    vi.spyOn(doc, "write").mockImplementation((...html) => {
      const parsed = new DOMParser().parseFromString(html.join(""), "text/html");
      doc.body.innerHTML = parsed.body.innerHTML;
    });
    const reopened = vi.spyOn(doc, "open").mockReturnValue(win);
    vi.spyOn(doc, "close").mockImplementation(() => undefined);
    writeBaleLabelPair(
      win,
      null,
      () => "<html><body>Paper job</body></html>",
      () => "<html><body>Sticker job</body></html>"
    );
    await vi.waitFor(() => expect(win.print).toHaveBeenCalledOnce());
    const stickerControl = Array.from(doc.querySelectorAll("button")).find(
      (button) => button.textContent === "Print separate sticker"
    );
    expect(stickerControl).toBeDefined();
    stickerControl?.click();
    await vi.waitFor(() => expect(doc.body.textContent).toContain("Sticker job"));
    await vi.waitFor(() => expect(win.print).toHaveBeenCalledTimes(2));
    expect(reopened).toHaveBeenCalledOnce();
    expect(doc.body.textContent).not.toContain("Paper job");
  });

  it("does not print when a popup closes after loading a document", async () => {
    const { doc, win } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const error = vi.fn();
    writeBaleLabelWindow(win, () => "LABEL", error);
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalled());
    Object.assign(win, { closed: true });
    loaded(logo);
    loaded(barcode);
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("print window")));
    expect(win.print).not.toHaveBeenCalled();
  });

  it("does not render after a company switch during metadata loading", async () => {
    const { win } = printTarget();
    let finish: (response: Response) => void = () => undefined;
    palette.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const render = vi.fn(() => "LABEL");
    const error = vi.fn();
    writeBaleLabelWindow(win, render, error);
    setLabelBannerCompanyScope(6, 2, false);
    finish(Response.json([]));
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("branding changed")));
    expect(render).not.toHaveBeenCalled();
    expect(win.print).not.toHaveBeenCalled();
  });
});
