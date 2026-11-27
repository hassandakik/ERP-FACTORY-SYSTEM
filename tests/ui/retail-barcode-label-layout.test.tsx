import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RETAIL_LABEL_LAYOUTS, RetailLabelSheet } from "@/pages/retail/retailLabelsParts";

describe("Retail printed barcode labels", () => {
  it.each(RETAIL_LABEL_LAYOUTS.map(({ id }) => id))("omits the item description in %s", (layout) => {
    const barcode = "2000000000022";
    const name = "JUMPFISH LADY JACKET BROWN XXL";
    const { container } = render(
      <RetailLabelSheet
        labels={[
          {
            variantId: 1,
            name,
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
    expect(screen.getAllByText("25.00 USD")).toHaveLength(2);
    expect(screen.getAllByText("BROWN · XXL")).toHaveLength(2);
    expect(screen.getAllByText(barcode)).toHaveLength(2);
    expect(screen.getAllByAltText(barcode)).toHaveLength(2);
    expect(container.querySelector(".rl-style")).toBeNull();
  });
});
