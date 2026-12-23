// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeBaleLabelPair, writeBaleLabelWindow } from "./baleLabelPrintWindow";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

/** Print-time palette request (GET label-design-colors): an empty palette by default. */
const palette = vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }));

/** A real (iframe) window, so the module drives an actual Window and Document. */
function printTarget() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const win = frame.contentWindow;
  if (!win) throw new Error("jsdom did not create the print window");
  const doc = win.document;
  let closed = false;
  // jsdom's iframe window has no `closed`; a popup does.
  Object.defineProperty(win, "closed", { configurable: true, get: () => closed });
  const target = {
    focus: vi.spyOn(win, "focus").mockImplementation(() => undefined),
    print: vi.spyOn(win, "print").mockImplementation(() => undefined),
    close: () => {
      closed = true;
    },
  };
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
  vi.restoreAllMocks();
  palette.mockClear();
  vi.stubGlobal("fetch", palette);
  setLabelBannerCompanyScope(5, 1, false);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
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
    expect(palette).toHaveBeenCalledOnce();
  });

  it("fits the text before printing and refuses a label field with no printable space", async () => {
    const { doc, target, win } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const label = doc.createElement("div");
    label.className = "branded-label";
    Object.defineProperty(label, "clientWidth", { configurable: true, value: 288 });
    const field = doc.createElement("div");
    field.setAttribute("data-fit-text", "");
    field.append(doc.createElement("span"));
    label.append(field);
    doc.body.append(label);
    const error = vi.fn();
    writeBaleLabelWindow(win, () => "LABEL", error);
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalled());
    loaded(logo);
    loaded(barcode);
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("no printable space")));
    expect(target.print).not.toHaveBeenCalled();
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
    vi.spyOn(doc, "open").mockImplementation(() => win);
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
    target.close();
    loaded(logo);
    loaded(barcode);
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("print window")));
    expect(target.print).not.toHaveBeenCalled();
  });

  it("does not render after a company switch during metadata loading", async () => {
    const { target, win } = printTarget();
    let finish!: () => void;
    palette.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = () => resolve(new Response("[]", { status: 200 }));
        })
    );
    const render = vi.fn(() => "LABEL");
    const error = vi.fn();
    writeBaleLabelWindow(win, render, error);
    setLabelBannerCompanyScope(6, 2, false);
    finish();
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("changed while printing")));
    expect(render).not.toHaveBeenCalled();
    expect(target.print).not.toHaveBeenCalled();
  });
});
