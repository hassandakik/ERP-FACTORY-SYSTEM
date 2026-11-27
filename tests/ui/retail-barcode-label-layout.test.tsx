import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RETAIL_LABEL_LAYOUTS, RetailLabelSheet } from "@/pages/retail/retailLabelsParts";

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
    expect(screen.getAllByText("25.00 USD")).toHaveLength(2);
    expect(screen.getAllByText("BROWN · XXL")).toHaveLength(2);
    expect(screen.getAllByText(barcode)).toHaveLength(2);
    expect(screen.getAllByAltText(barcode)).toHaveLength(2);
    expect(container.querySelector(".rl-style")).toBeNull();
    expect(container.querySelectorAll(".rl-category")).toHaveLength(2);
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
