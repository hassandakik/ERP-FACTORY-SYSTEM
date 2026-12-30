import { afterEach, describe, expect, it, vi } from "vitest";
import { PRINT } from "@shared/printStyles";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { captureReportCard, reportCardFooter } from "./reportCard";

const drawn = vi.fn(async (_card: HTMLElement) => document.createElement("canvas"));

function card() {
  const element = document.createElement("div");
  element.innerHTML = `<h1 style="background:${PRINT.brand}">Statement</h1>${reportCardFooter()}`;
  return element;
}

describe("a report drawn as a picture", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("carries the company's name and accent colour", async () => {
    const appearance = { ...DEFAULT_EXCEL_APPEARANCE_SETTINGS, accentColor: "#0F766E" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ appearance, companyName: "Kitwe Trading" })))
    );
    const element = card();
    await captureReportCard(element, async () => drawn);

    expect(drawn).toHaveBeenLastCalledWith(element, expect.objectContaining({ scale: 2 }));
    expect(element.style.getPropertyValue("--report-brand")).toBe("#0F766E");
    expect(element.textContent).toContain("Kitwe Trading");
  });

  it("is still drawn, in the standard design, when the saved one cannot be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 }))
    );
    const element = card();
    await captureReportCard(element, async () => drawn);

    expect(element.style.getPropertyValue("--report-brand")).toBe("");
    expect(element.textContent).toContain("DAKZO SYSTEMS");
  });
});
