// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeBaleLabelPair, writeBaleLabelWindow } from "./baleLabelPrintWindow";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

/** The branding request every print makes first. */
const branding = vi.fn<() => Promise<Response>>();

function printTarget() {
  const doc = document.implementation.createHTMLDocument();
  const target = { document: doc, closed: false, focus: vi.fn(), print: vi.fn() };
  const win: Window = Object.assign(Object.create(null), target);
  return { doc, target: win, print: target.print, close: () => Object.assign(win, { closed: true }) };
}

/** A label field whose text is too tall for its box until the font has shrunk. */
function tallText(doc: Document) {
  Object.defineProperty(doc, "defaultView", { configurable: true, value: window });
  const label = doc.createElement("div");
  label.className = "branded-label";
  label.innerHTML = '<div data-fit-text style="font-size: 40px"><span>LADIES SWEATER</span></div>';
  doc.body.append(label);
  const field = label.querySelector<HTMLElement>("[data-fit-text]");
  const text = label.querySelector<HTMLElement>("span");
  if (!field || !text) throw new Error("The label field is missing.");
  Object.defineProperty(label, "clientWidth", { value: 288 });
  Object.defineProperty(field, "clientWidth", { value: 200 });
  Object.defineProperty(field, "clientHeight", { value: 20 });
  Object.defineProperty(text, "scrollHeight", { get: () => parseFloat(field.style.fontSize || "40") });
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
  vi.restoreAllMocks();
  branding.mockReset().mockImplementation(async () => Response.json([]));
  vi.stubGlobal("fetch", branding);
  setLabelBannerCompanyScope(5, 1, false);
});

afterEach(() => vi.unstubAllGlobals());

describe("actual branded-label print window", () => {
  it("waits for both artwork and barcode before fitting the text and printing", async () => {
    const { doc, print, target } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const field = tallText(doc);
    let printedFontSize = 0;
    print.mockImplementation(() => {
      printedFontSize = parseFloat(field.style.fontSize);
    });
    writeBaleLabelWindow(target, () => "LABEL");
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalledWith("LABEL"));
    expect(print).not.toHaveBeenCalled();
    loaded(logo);
    expect(print).not.toHaveBeenCalled();
    loaded(barcode);
    await vi.waitFor(() => expect(print).toHaveBeenCalledOnce());
    expect(printedFontSize).toBeGreaterThan(0);
    expect(printedFontSize).toBeLessThanOrEqual(21);
  });

  it("cancels on a missing barcode rather than printing an unusable sticker", async () => {
    const { doc, print, target } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const error = vi.fn();
    writeBaleLabelWindow(target, () => "LABEL", error);
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalled());
    loaded(logo);
    barcode.dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("barcode")));
    expect(print).not.toHaveBeenCalled();
  });

  it("offers a separate sticker in the paper tab when the second popup is blocked", async () => {
    const { doc, print, target } = printTarget();
    vi.spyOn(doc, "write").mockImplementation((...html) => {
      const parsed = new DOMParser().parseFromString(html.join(""), "text/html");
      doc.body.innerHTML = parsed.body.innerHTML;
    });
    doc.open = vi.fn();
    vi.spyOn(doc, "close").mockImplementation(() => undefined);
    writeBaleLabelPair(
      target,
      null,
      () => "<html><body>Paper job</body></html>",
      () => "<html><body>Sticker job</body></html>"
    );
    await vi.waitFor(() => expect(print).toHaveBeenCalledOnce());
    const stickerControl = Array.from(doc.querySelectorAll("button")).find(
      (button) => button.textContent === "Print separate sticker"
    );
    expect(stickerControl).toBeDefined();
    stickerControl?.click();
    await vi.waitFor(() => expect(doc.body.textContent).toContain("Sticker job"));
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(2));
    expect(doc.body.textContent).not.toContain("Paper job");
  });

  it("never auto-prints an uncertain alternate sheet when switching review previews", async () => {
    const { doc, print, target } = printTarget();
    vi.spyOn(doc, "write").mockImplementation((...html) => {
      doc.body.innerHTML = new DOMParser().parseFromString(html.join(""), "text/html").body.innerHTML;
    });
    doc.open = vi.fn();
    vi.spyOn(doc, "close").mockImplementation(() => undefined);
    const paper = { label: "View paper labels", render: () => "<html><body>Paper job</body></html>" };
    const sticker = { label: "View sticker labels", render: () => "<html><body>Sticker job</body></html>", confirmationRequired: true };
    writeBaleLabelWindow(target, paper.render, undefined, {
      current: paper, alternate: sticker, reviewMode: true, autoPrint: true,
    });
    await vi.waitFor(() => expect(print).toHaveBeenCalledOnce());
    const button = (label: string) => Array.from(doc.querySelectorAll("button")).find(item => item.textContent === label);
    button(sticker.label)?.click();
    await vi.waitFor(() => expect(doc.querySelector("[role=alert]")?.textContent).toContain("only missing pages"));
    expect(print).toHaveBeenCalledOnce();
    button(paper.label)?.click();
    await vi.waitFor(() => expect(button(sticker.label)).toBeDefined());
    expect(print).toHaveBeenCalledOnce();
    button(sticker.label)?.click();
    await vi.waitFor(() => expect(doc.querySelector("[role=alert]")).not.toBeNull());
    button("Print this label")?.click();
    expect(print).toHaveBeenCalledTimes(2);
  });

  it("does not print when a popup closes after loading a document", async () => {
    const { doc, print, target, close } = printTarget();
    const { logo, barcode } = renderWithImages(doc);
    const error = vi.fn();
    writeBaleLabelWindow(target, () => "LABEL", error);
    await vi.waitFor(() => expect(doc.write).toHaveBeenCalled());
    close();
    loaded(logo);
    loaded(barcode);
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("print window")));
    expect(print).not.toHaveBeenCalled();
  });

  it("does not render after a company switch during metadata loading", async () => {
    const { print, target } = printTarget();
    const { promise, resolve } = Promise.withResolvers<Response>();
    branding.mockImplementationOnce(() => promise);
    const render = vi.fn(() => "LABEL");
    const error = vi.fn();
    writeBaleLabelWindow(target, render, error);
    setLabelBannerCompanyScope(6, 2, false);
    resolve(Response.json([]));
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringMatching(/Company|branding changed/)));
    expect(render).not.toHaveBeenCalled();
    expect(print).not.toHaveBeenCalled();
  });
});
