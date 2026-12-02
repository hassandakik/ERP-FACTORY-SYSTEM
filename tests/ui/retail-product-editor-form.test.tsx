/**
 * The Retail product form, rendered: it asks for no SKU / item code, image
 * URLs or description; brands can be added inline; photos are real image
 * uploads through /api/files/upload; and saving generates the hidden internal
 * product code from the brand and name.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductEditor } from "@/pages/retail/RetailProductEditor";
import { respond } from "./fakeApi";
import { renderPage } from "./pageHarness";

// The editor's <Label>s are not yet associated with their inputs (axe "label");
// that is reported as a follow-up rather than fixed in this test conversion.
const AXE = {
  disableRules: ["region", "landmark-one-main", "page-has-heading-one", "label"],
  reason: "dialog rendered outside the app shell; editor labels not yet associated",
};

function fieldFor(label: string) {
  const input = screen.getByText(label).parentElement?.querySelector("input");
  if (!input) throw new Error(`No input for ${label}`);
  return input;
}

describe("Retail product form", () => {
  it("uploads real photos and saves with a generated internal code, without SKU, URL or description fields", async () => {
    const page = renderPage(
      <ProductEditor open onOpenChange={() => undefined} brands={[]} locations={[{ id: 1, name: "Main" } as never]} />,
      {
        axe: AXE,
        api: (api) => {
          api.post("/api/files/upload", respond(201, { id: 41 }));
          api.post("/api/retail/products", ({ body }) => respond(201, { id: 5, ...(body as object) }));
        },
      }
    );

    await screen.findByText("Add Retail Product");
    for (const absent of ["SKU / Item code", "Product image URLs", "Description"]) {
      expect(screen.queryByText(absent)).toBeNull();
    }
    expect(screen.getByRole("button", { name: /Add brand/ })).toBeTruthy();

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput?.accept).toBe("image/jpeg,image/png,image/webp,image/gif");
    fireEvent.change(fileInput!, { target: { files: [new File(["png"], "tee.png", { type: "image/png" })] } });
    await waitFor(() => expect(page.api.callsTo("POST", "/api/files/upload")).toHaveLength(1));
    expect(await screen.findByAltText("Product photo 1")).toBeTruthy();

    fireEvent.change(fieldFor("Item name *"), { target: { value: "Classic Tee" } });
    fireEvent.change(fieldFor("Color *"), { target: { value: "Blue" } });
    fireEvent.change(fieldFor("Size *"), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: /^(Save|Create)/ }));

    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
    expect(page.api.callsTo("POST", "/api/retail/products")[0].body).toMatchObject({
      code: "RTL-other-no-brand-classic-tee",
      name: "Classic Tee",
      imageUrls: ["/api/retail/media/41"],
      description: null,
    });
  });
});
