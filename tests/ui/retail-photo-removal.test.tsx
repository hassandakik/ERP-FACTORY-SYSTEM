import { defined } from "@shared/defined";
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VariantImages } from "@/pages/retail/ProductVariantImages";
import { blankVariant } from "@/pages/retail/retailInventoryTypes";

const photos = ["/api/retail/media/1", "/api/retail/media/2", "/api/retail/media/3"];

function Harness() {
  const [variant, setVariant] = useState({ ...blankVariant(), imageUrls: photos });
  return (
    <VariantImages
      variant={variant}
      variantIndex={0}
      updateVariant={(_, patch) => setVariant((current) => ({ ...current, ...patch }))}
      uploadVariantImages={vi.fn()}
      uploadingVariantIndex={null}
    />
  );
}

describe("retail photo removal", () => {
  it("keeps a visible overlay control and removes only the selected variant photo", () => {
    render(<Harness />);
    const remove = screen.getByRole("button", { name: "Remove variant photo 2" });
    expect(remove.getAttribute("title")).toBe("Delete photo");
    for (const token of ["absolute", "z-10", "no-default-hover-elevate", "no-default-active-elevate"]) {
      expect(remove.classList.contains(token)).toBe(true);
    }
    expect(remove.querySelector("svg.lucide-trash-2")).not.toBeNull();
    fireEvent.click(remove);
    expect(screen.getAllByRole("img").map((img) => img.getAttribute("src"))).toEqual([
      photos[0] + "?v=2&size=thumb",
      photos[2] + "?v=2&size=thumb",
    ]);
    expect(screen.getByText("Main")).toBeTruthy();
  });

  it("promotes the next image after removing the cover and allows removing every photo", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Remove variant photo 1" }));
    const main = screen.getByAltText("Variant photo 1");
    expect(main.getAttribute("src")).toBe(photos[1] + "?v=2&size=thumb");
    expect(within(defined(main.parentElement, "main.parentElement")).getByText("Main")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove variant photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove variant photo 1" }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("Main")).toBeNull();
  });
});
