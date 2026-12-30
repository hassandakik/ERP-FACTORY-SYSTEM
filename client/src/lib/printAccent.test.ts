import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportPrintCss } from "@shared/printStyles";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { printDocument } from "./printDocument";

const page = `<style>${reportPrintCss()}</style><h1>Statement</h1>`;

function openWindow() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const win = frame.contentWindow as Window;
  vi.spyOn(window, "open").mockReturnValue(win);
  return { win, print: vi.spyOn(win, "print").mockImplementation(() => undefined) };
}

describe("printing a report in the company's colour", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it("prints with the accent colour the company saved", async () => {
    const appearance = { ...DEFAULT_EXCEL_APPEARANCE_SETTINGS, accentColor: "#0F766E" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ appearance, companyName: "Kitwe" })))
    );
    const { win, print } = openWindow();

    printDocument(page);
    await vi.advanceTimersByTimeAsync(1000);

    expect(win.document.documentElement.style.getPropertyValue("--report-brand")).toBe("#0F766E");
    expect(print).toHaveBeenCalledOnce();
  });

  it("still prints when the saved design never arrives", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined))
    );
    const { print } = openWindow();

    printDocument(page);
    await vi.advanceTimersByTimeAsync(1600);

    expect(print).toHaveBeenCalledOnce();
  });
});
