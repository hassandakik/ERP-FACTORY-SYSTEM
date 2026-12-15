/**
 * Large Retail catalogs: inventory and POS item photos load lazily, decode off
 * the main thread and request the thumbnail representation.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductImage, RetailImage } from "@/pages/retail/RetailProductImage";
import { RetailItemImage } from "@/pages/pos/RetailScanFeedback";
import type { RetailProduct, RetailVariant } from "@/pages/retail/retailInventoryTypes";

const noVariants: RetailVariant[] = [];

const expectLazyThumbnail = (img: HTMLElement, id: number) => {
  expect(img.getAttribute("loading")).toBe("lazy");
  expect(img.getAttribute("decoding")).toBe("async");
  expect(img.getAttribute("src")).toBe(`/api/retail/media/${id}?v=2&size=thumb`);
};

describe("Retail catalog photos", () => {
  it("load lazily as thumbnails in inventory and at the POS", () => {
    render(
      <>
        <RetailImage src="/api/retail/media/1" alt="Inventory photo" />
        <ProductImage
          product={{ name: "Tee", imageUrls: ["/api/retail/media/2"], variants: noVariants } as RetailProduct}
        />
        <RetailItemImage item={{ name: "POS tee", imageUrls: ["/api/retail/media/3"] }} />
      </>
    );
    const [inventory, product, pos] = screen.getAllByRole("img");
    expectLazyThumbnail(inventory, 1);
    expectLazyThumbnail(product, 2);
    expectLazyThumbnail(pos, 3);
  });
});
