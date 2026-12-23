/** Reprinting bale labels: pick a location, narrow and tick bales, choose a sheet design, and print. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import FactoryReprintLabels from "@/pages/factory/reprint-labels/FactoryReprintLabels";
import * as zebra from "@/lib/zebraPrint";
import { PRIORITY_PRINT_BATCH_URL } from "@/lib/priorityPrintPreflight";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { capturePrints } from "./downloads";

const bale = (id: number, articleCode: string | null, productName: string | null) => ({
  bale: {
    id,
    baleCode: `B-${id}`,
    referenceNumber: `REF-${id}`,
    articleCode,
    productName,
    category: "Mixed",
    weightKg: "45.5",
    quantity: 100,
    status: "IN_STOCK",
  },
  product: null,
});
const BALES = [bale(1, "SH1", "Shirts"), bale(2, "TR1", "Trousers"), bale(3, null, null)];

async function open(bales: object = BALES, options: RenderPageOptions = {}) {
  const page = renderPage(<FactoryReprintLabels />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get("/api/locations", [
        { id: 4, code: "M", name: "Main Store", city: "Accra", country: null },
        { id: 5, code: "S", name: "Second Store", city: null, country: null },
      ]);
      api.get("/api/factory/bales", typeof bales === "function" ? () => bales() : bales);
      api.post(PRIORITY_PRINT_BATCH_URL, ({ body }) => ({
        results: (body as { items: Array<{ baleId: number }> }).items.map(({ baleId }) => ({
          baleId,
          referenceNumber: `REF-${baleId}`,
          priorityAllocation: null,
        })),
      }));
      api.get("/api/factory/label-design-colors", [
        {
          id: 1,
          slug: "blue",
          label: "Blue",
          colorHex: "#0000ff",
          isDefault: true,
          hasCustom: false,
          lastModified: null,
        },
      ]);
      api.post("/api/bale-label-prints/reprint", { priorityAllocation: null });
      options.api?.(api);
    },
  });
  await waitFor(() => expect(page.api.callsTo("GET", "/api/locations").length).toBeGreaterThan(0));
  await page.user.click(screen.getByTestId("select-location-trigger"));
  await page.user.click(await screen.findByTestId("option-location-4"));
  return page;
}

describe("Reprint labels", () => {
  it("prints only the ticked bales the filter still shows", async () => {
    const prints = capturePrints();
    const page = await open();
    await page.user.click(await screen.findByTestId("button-select-all"));
    expect(screen.getByTestId("button-print-selected")).toHaveTextContent("Print 3 Label(s)");
    await page.user.type(screen.getByTestId("input-search-bales"), "shirts");
    expect(screen.getByTestId("button-print-selected")).toHaveTextContent("Print 1 Label(s)");
    await page.user.click(screen.getByTestId("button-print-selected"));
    await page.user.click(await screen.findByTestId("button-design-cancel"));
    expect(prints).toHaveLength(0);
    await page.user.click(screen.getByTestId("button-print-selected"));
    await screen.findByTestId("button-design-cancel");
    await page.user.click(screen.getByTestId("button-design-blue"));
    await waitFor(() => expect(prints).toHaveLength(2));
    expect(prints[0]).toContain("REF-1");
    expect(prints[0]).not.toContain("REF-2");
    expect(page.sent("POST", "/api/bale-label-prints/reprint").at(-1)).toEqual({ baleId: 1 });
  });

  it("narrows by article code and ticks bales one by one", async () => {
    const page = await open();
    await screen.findByTestId("row-bale-1");
    await page.user.click(screen.getByTestId("checkbox-bale-1"));
    await page.user.click(screen.getByTestId("card-bale-2"));
    expect(screen.getByText("· 2 selected")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("checkbox-bale-mobile-2"));
    await page.user.click(screen.getByTestId("row-bale-1"));
    expect(screen.queryByText(/\d selected$/)).toBeNull();
    await page.user.click(screen.getByTestId("button-article-code-filter"));
    await page.user.type(await screen.findByTestId("input-article-code-search"), "zzz");
    expect(screen.getByText("No article codes found")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear article code search" }));
    await page.user.click(screen.getByTestId("checkbox-article-SH1"));
    expect(screen.queryByTestId("row-bale-2")).toBeNull();
    await page.user.click(screen.getByTestId("checkbox-article-SH1"));
    expect(screen.getByTestId("row-bale-2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("checkbox-article-TR1"));
    await page.user.click(screen.getByTestId("button-clear-article-filters"));
    await page.user.click(screen.getByTestId("checkbox-article-TR1"));
    await page.user.keyboard("{Escape}");
    await page.user.type(screen.getByTestId("input-search-bales"), "shirts");
    expect(await screen.findByText("No bales match the filter.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("chip-article-TR1"));
    expect(screen.getByTestId("row-bale-1")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-select-all"));
    await page.user.click(screen.getByTestId("button-select-all"));
    expect(screen.getByTestId("button-print-selected")).toBeDisabled();
  });

  it("says when pop-ups are blocked or the labels could not be prepared", async () => {
    capturePrints(true);
    let refused = true;
    const page = await open(BALES, {
      api: (api) =>
        api.post("/api/bale-label-prints/reprint", () =>
          refused ? respond(409, { message: "Bale was sold" }) : { priorityAllocation: null }
        ),
    });
    await page.user.click(await screen.findByTestId("button-select-all"));
    await page.user.click(screen.getByTestId("button-print-selected"));
    expect(await screen.findByText("Bale was sold")).toBeInTheDocument();
    refused = false;
    await page.user.click(screen.getByTestId("button-print-selected"));
    await screen.findByTestId("button-design-cancel");
    await page.user.click(screen.getByTestId("button-design-blue"));
    expect(await screen.findByText("Please allow pop-ups to print labels")).toBeInTheDocument();
  });

  it("sends labels to the Zebra printer, or to the browser on A5 when it cannot be reached", async () => {
    const prints = capturePrints();
    const zpl = vi.spyOn(zebra, "printRawZpl").mockResolvedValueOnce().mockRejectedValueOnce(new Error("Printer off"));
    const page = await open([bale(1, "SH1", "Shirts")]);
    zebra.setPrintMode("ZEBRA_RAW");
    localStorage.setItem("label_paper_format", "A5");
    await page.user.click(await screen.findByTestId("button-select-all"));
    await page.user.click(screen.getByTestId("button-print-selected"));
    expect(await screen.findByText("1 label(s) sent to Zebra printer")).toBeInTheDocument();
    expect(zpl.mock.calls[0][0]).toContain("REF-1");
    expect(prints).toHaveLength(0);
    await page.user.click(screen.getByTestId("button-print-selected"));
    expect(await screen.findByText("Printer off")).toBeInTheDocument();
    expect(prints).toHaveLength(2);
  });

  it("offers a retry when the bales could not be loaded, then says the location is empty", async () => {
    let answer: object = respond(500, {});
    const page = await open(() => answer);
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = [];
    await page.user.click(retry);
    expect(await screen.findByText("No bales in stock at this location.")).toBeInTheDocument();
  });
});
