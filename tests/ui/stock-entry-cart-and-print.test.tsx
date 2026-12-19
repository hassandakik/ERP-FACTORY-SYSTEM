/**
 * Factory Stock Entry, exercised on the real tab: an entry holds at most two
 * product lines but any number of bales, an existing line keeps increasing
 * once two lines are present, and confirming opens the A4 and sticker print
 * windows and posts the entry without locking the screen while those print
 * tabs stay open.
 */
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "./helpers";
import { stubFetchRoutes } from "./pageMocks";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
const company = vi.hoisted(() => ({ name: "Beirut Factory" }));
vi.mock("@/contexts/CompanyContext", async () => {
  const { companyMock } = await import("./pageMocks");
  return {
    ...companyMock,
    useCompany: () => {
      const context = companyMock.useCompany();
      return { ...context, selectedCompany: { ...context.selectedCompany, name: company.name } };
    },
  };
});
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);
vi.mock("@/components/MobileBarcodeScanner", () => ({ MobileBarcodeScanner: () => null }));

import { StockEntryTab } from "@/pages/factory/bale-stock-entry/StockEntryTab";

const products = [1, 2, 3].map((id) => ({
  id,
  name: `PRODUCT ${id}`,
  code: `P${id}`,
  articleCode: `ART${id}`,
  weightPerBaleKg: "25",
  active: true,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.removeItem("label_paper_format");
  company.name = "Beirut Factory";
});

async function mount(articleCode = "H&M10014") {
  const fetchMock = stubFetchRoutes({
    "/api/factory/bale-products": products,
    "/api/factory/stock-entry": {
      bales: [
        {
          id: 7,
          productId: 1,
          referenceNumber: "REF300000",
          articleCode,
          productName: "PRODUCT 1",
          weightKg: "25",
        },
      ],
    },
    "/api/locations": [{ id: 9, name: "Main Store", active: true, isFactoryStore: true }],
  });
  renderWithProviders(<StockEntryTab />);
  await screen.findByTestId("input-scan-product");
  return fetchMock;
}

async function add(code: string) {
  const input = screen.getByTestId("input-scan-product");
  fireEvent.change(input, { target: { value: code } });
  await act(async () => {
    fireEvent.keyDown(input, { key: "Enter" });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const lines = () =>
  [...document.querySelectorAll('[data-testid^="row-cart-"]')].map((row) => row.getAttribute("data-testid"));

describe("Factory stock entry", () => {
  it("allows two product lines with any number of bales, and grows an existing line", async () => {
    await mount();
    await waitFor(async () => {
      await add("P1");
      expect(lines()).toEqual(["row-cart-1"]);
    });
    await add("P2");
    await add("P3");
    expect(lines()).toEqual(["row-cart-1", "row-cart-2"]);

    // An existing line keeps increasing with two lines present, past any bale cap.
    for (let index = 0; index < 30; index += 1) await add("P1");
    expect(screen.getByTestId("input-qty-1")).toHaveValue("31");
    for (let index = 0; index < 5; index += 1) fireEvent.click(screen.getByTestId("button-qty-plus-2"));
    expect(screen.getByTestId("input-qty-2")).toHaveValue("6");
  });

  it.each([
    ["German Goods", "A4", true],
    ["German Goods Factory", "A5", true],
    ["Beirut Factory", "A4", false],
  ])(
    "prints the expected company logo for %s (%s) while keeping Stock Entry usable",
    async (name, paper, isGermanGoods) => {
      company.name = name;
      localStorage.setItem("label_paper_format", paper);
      const articleCode = paper === "A4" ? "H&M11014" : "H&M10014";
      const fetchMock = await mount(articleCode);
      const output: string[] = [];
      const ignore = (): void => undefined;
      // A print popup that records what the page writes. Own properties shadow
      // the jsdom window it inherits from, so nothing else is reached.
      const popupBase: Window = Object.create(window);
      const popup = Object.defineProperties(popupBase, {
        closed: { value: false },
        close: { value: ignore },
        focus: { value: ignore },
        print: { value: ignore },
        location: { value: { replace: (_url: string | URL): void => undefined, href: "" } },
        document: {
          value: { open: ignore, write: (markup: string) => output.push(markup), close: ignore, images: [] },
        },
      });
      const open = vi.spyOn(window, "open").mockImplementation(() => popup);
      await waitFor(async () => {
        await add("P1");
        expect(lines()).toEqual(["row-cart-1"]);
      });
      fireEvent.click(screen.getByTestId("button-confirm-stock-entry"));
      const design = screen.queryByTestId("button-design-none");
      if (design) fireEvent.click(design);
      fireEvent.click(await screen.findByTestId("button-dialog-confirm-entry"));

      expect(open.mock.calls.slice(0, 2)).toEqual([
        ["", "_blank"],
        ["", "_blank"],
      ]);
      await waitFor(() =>
        expect(
          fetchMock.mock.calls.some(
            ([, init]: unknown[]) => String((init as RequestInit | undefined)?.method).toUpperCase() === "POST"
          )
        ).toBe(true)
      );
      await waitFor(() => expect(output).toHaveLength(2));
      expect(output[0]).toContain(paper === "A5" ? "A5 Bale Labels" : "A4 Bale Labels");
      expect(output[1]).toContain("Sticker Labels");
      if (paper === "A4") {
        const paperDoc = new DOMParser().parseFromString(output[0], "text/html");
        expect(paperDoc.querySelector(".a4-banner-img")?.getAttribute("src")).toContain("/labels/hmd-purple.jpg");
        expect(Boolean(paperDoc.querySelector(".a4-company-banner"))).toBe(isGermanGoods);
      }
      for (const html of output) {
        const doc = new DOMParser().parseFromString(html, "text/html");
        expect(doc.querySelector(".logo-section")?.textContent?.trim()).toBe(isGermanGoods ? "H&M" : "");
        expect(doc.querySelector(".logo-section img")).toBeNull();
        expect(Boolean(doc.querySelector(".label-logo-spacer"))).toBe(!isGermanGoods);
        expect(doc.body.textContent).toContain(articleCode);
        expect(doc.querySelector('img[src="/api/barcode/REF300000"]')).not.toBeNull();
        if (html === output[1] || paper === "A5") expect(doc.querySelector(".a4-banner-img")).toBeNull();
      }
      // The scanner stays usable while the print tabs are open.
      expect(screen.getByTestId("input-scan-product")).toBeEnabled();
      expect(screen.queryByText(/Close both print tabs/)).not.toBeInTheDocument();
    }
  );
});
