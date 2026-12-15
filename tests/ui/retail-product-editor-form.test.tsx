/**
 * The Retail product form, rendered: it asks for no SKU / item code, image
 * URLs or description; brands can be added inline; photos are real image
 * uploads through /api/files/upload; and saving generates the hidden internal
 * product code without a manually entered name.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductEditor } from "@/pages/retail/RetailProductEditor";
import { respond } from "./fakeApi";
import { renderPage } from "./pageHarness";

// Every field is labelled (axe "label" runs); only the page-shell rules are off.
const AXE = {
  disableRules: ["region", "landmark-one-main", "page-has-heading-one"],
  reason: "dialog rendered outside the app shell",
};

// Finding a field by its visible label proves the label is linked to it.
function fieldFor(label: string) {
  return screen.getByLabelText(label);
}

describe("Retail product form", () => {
  it("uploads real photos and saves with a generated internal code, without SKU, URL or description fields", async () => {
    const page = renderPage(
      <ProductEditor
        open
        onOpenChange={() => undefined}
        brands={[]}
        locations={[{ id: 1, code: "MAIN", name: "Main" }]}
      />,
      {
        axe: AXE,
        api: (api) => {
          api.post("/api/files/upload", respond(201, { id: 41 }));
          api.post("/api/retail/products", ({ body }) => respond(201, { id: 5, ...(body as object) }));
        },
      }
    );

    await screen.findByText("Add Retail Product");
    for (const absent of ["Item name *", "SKU / Item code", "Product image URLs", "Description"]) {
      expect(screen.queryByText(absent)).toBeNull();
    }
    expect(screen.getByRole("combobox", { name: "Brand" })).toBeTruthy();

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput?.accept).toBe("image/jpeg,image/png,image/webp,image/gif");
    fireEvent.change(defined(fileInput, "fileInput"), {
      target: { files: [new File(["png"], "tee.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(page.api.callsTo("POST", "/api/files/upload")).toHaveLength(1));
    expect(await screen.findByAltText("Product photo 1")).toBeTruthy();

    fireEvent.change(fieldFor("Color *"), { target: { value: "Blue" } });
    fireEvent.change(fieldFor("Size *"), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: /^(Save|Create)/ }));

    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
    expect(page.api.callsTo("POST", "/api/retail/products")[0].body).toMatchObject({
      code: expect.stringMatching(/^RTL-[0-9a-f-]{36}$/),
      name: "Retail item",
      imageUrls: ["/api/retail/media/41"],
      description: null,
    });
  });
});
