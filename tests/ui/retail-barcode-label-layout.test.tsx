import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { prepareRetailLabelSvgs, RETAIL_LABEL_LAYOUTS, RetailLabelSheet } from "@/pages/retail/retailLabelsParts";

describe("Retail printed barcode labels", () => {
  it.each(RETAIL_LABEL_LAYOUTS.map(({ id }) => id))("prints the category but omits the item description in %s", (layout) => {
    const barcode = "2000000000022";
    const name = "JUMPFISH LADY JACKET BROWN XXL";
    const { container } = render(
      <RetailLabelSheet
        labels={[
          {
            variantId: 1,
            name,
            category: "LADY JACKET",
            brand: "JUMPFISH",
            color: "BROWN",
            size: "XXL",
            barcode,
            sellingPrice: 25,
            copies: 2,
          },
        ]}
        layout={layout}
        showPrice
        currency="USD"
        svgs={{ [barcode]: "data:image/svg+xml,%3Csvg%3E%3C/svg%3E" }}
      />
    );
    expect(screen.queryByText(name)).toBeNull();
    expect(screen.getAllByText("JUMPFISH")).toHaveLength(2);
    expect(screen.getAllByText("LADY JACKET")).toHaveLength(2);
    expect(screen.getAllByText("$25")).toHaveLength(2);
    expect(screen.getAllByText("BROWN · XXL")).toHaveLength(2);
    expect(screen.getAllByText(barcode)).toHaveLength(2);
    expect(screen.getAllByAltText(barcode)).toHaveLength(2);
    expect(container.querySelector(".rl-style")).toBeNull();
    expect(container.querySelectorAll(".rl-category")).toHaveLength(2);
  });

  it.each([
    { price: 25, currency: undefined, expected: "$25" },
    { price: 25, currency: "USD", expected: "$25" },
    { price: 25.5, currency: "USD", expected: "$25.5" },
    { price: 25.75, currency: "USD", expected: "$25.75" },
    { price: 25.05, currency: "USD", expected: "$25.05" },
    { price: 1250, currency: "USD", expected: "$1,250" },
    { price: 0, currency: "USD", expected: "$0" },
    { price: 25, currency: "EUR", expected: "25 EUR" },
  ])("prints $expected without redundant decimals", ({ price, currency, expected }) => {
    render(
      <RetailLabelSheet
        labels={[
          {
            variantId: 1,
            name: "Full description",
            category: "Jackets",
            brand: "Brand",
            color: "Black",
            size: "M",
            barcode: "2000000000022",
            sellingPrice: price,
            copies: 1,
          },
        ]}
        layout="thermal-50x30"
        showPrice
        currency={currency}
        svgs={{}}
      />
    );
    expect(screen.getByText(expected)).toBeTruthy();
  });

  it.each([null, "", "   "])("omits the category line when no category is saved (%s)", (category) => {
    const { container } = render(
      <RetailLabelSheet
        labels={[
          {
            variantId: 1,
            name: "Full description",
            category,
            brand: "Brand",
            color: "Black",
            size: "M",
            barcode: "2000000000022",
            sellingPrice: 25,
            copies: 1,
          },
        ]}
        layout="thermal-50x30"
        showPrice={false}
        svgs={{}}
      />
    );
    expect(container.querySelector(".rl-category")).toBeNull();
    expect(container.querySelector(".rl-price")).toBeNull();
    expect(screen.queryByText("Full description")).toBeNull();
  });
});

describe("Retail bulk print sheets", () => {
  const labels = [
    { variantId: 1, name: "Style A", category: "Jackets", brand: "Brand", color: "Black", size: "M",
      barcode: "2000000000022", sellingPrice: 25, copies: 24,
      barcodeSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="10" height="40"/></svg>' },
    { variantId: 2, name: "Style B", category: "Jackets", brand: "Brand", color: "Red", size: "L",
      barcode: "2000000000039", sellingPrice: 30, copies: 3,
      barcodeSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="20" height="40"/></svg>' },
  ];

  it("includes all 27 barcodes in two A4 sheets with no individual image fetches", () => {
    const svgs = prepareRetailLabelSvgs(labels);
    const { container } = render(<RetailLabelSheet labels={labels} layout="a4-24" showPrice svgs={svgs} />);
    const pages = [...container.querySelectorAll(".rl-a4-page")];
    expect(pages.map((page) => page.querySelectorAll(".rl-label").length)).toEqual([24, 3]);
    expect(screen.getAllByAltText(labels[0].barcode)).toHaveLength(24);
    expect(screen.getAllByAltText(labels[1].barcode)).toHaveLength(3);
    expect(container.querySelectorAll('img[src^="data:image/svg+xml"]')).toHaveLength(27);
  });

  it("rejects a partial job instead of printing incomplete labels", () => {
    expect(() => prepareRetailLabelSvgs([labels[0], { ...labels[1], barcodeSvg: undefined }])).toThrow(/Barcode image missing/);
    expect(() => prepareRetailLabelSvgs([])).toThrow(/No barcode/);
  });
});
