/**
 * Keyboard saving and the photo limits that hold even when a file reaches a
 * full photo input: Ctrl+Enter saves once, other keys and held-down repeats
 * send nothing, a full product or variant uploads nothing more, an upload
 * that answers without a file id is reported, and brands added one after the
 * other stay selectable.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../fakeApi";
import { JACKET } from "./retail-inventory-fixtures";
import { openEditor, setField } from "./retail-product-editor-fixtures";

function photo(name: string): File {
  return new File(["img"], name, { type: "image/png" });
}

describe("Retail product editor: keyboard and photo limits", () => {
  it("saves with Ctrl+Enter, ignoring plain Enter and held-down repeats", async () => {
    const page = openEditor({ api: (api) => api.post("/api/retail/products", respond(201, { id: 5 })) });
    await setField(page, "Size *", "M");
    const dialog = screen.getByRole("dialog", { name: "Add Retail Product" });

    fireEvent.keyDown(dialog, { key: "Enter" });
    fireEvent.keyDown(dialog, { key: "Enter", ctrlKey: true, repeat: true });
    fireEvent.keyDown(dialog, { key: "s", ctrlKey: true });
    expect(page.writes()).toEqual([]);

    fireEvent.keyDown(dialog, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
  });

  it("uploads nothing more once the product already has eight photos", async () => {
    const urls = Array.from({ length: 8 }, (_, index) => "/api/retail/media/" + (index + 1));
    const page = openEditor({ product: { ...JACKET, imageUrls: urls } });
    fireEvent.change(screen.getByLabelText("Product images"), { target: { files: [photo("extra.png")] } });
    expect(await screen.findByText("Image limit reached")).toBeTruthy();
    expect(page.api.callsTo("POST", "/api/files/upload")).toEqual([]);
  });

  it("uploads nothing more once a variant's photo slots are full", async () => {
    const urls = Array.from({ length: 4 }, (_, index) => "/api/retail/media/" + (index + 1));
    const product = { ...JACKET, variants: [{ ...JACKET.variants[0], imageUrls: urls }] };
    const page = openEditor({ product });
    fireEvent.change(screen.getByLabelText("Variant images"), { target: { files: [photo("extra.png")] } });
    expect(await screen.findByText("Variant image limit reached")).toBeTruthy();
    expect(page.api.callsTo("POST", "/api/files/upload")).toEqual([]);
  });

  it.each([
    ["Product images", "Image upload failed"],
    ["Variant images", "Variant image upload failed"],
  ])("reports an upload to %s that answers without a file", async (label, title) => {
    const page = openEditor({ api: (api) => api.post("/api/files/upload", respond(204)) });
    fireEvent.change(screen.getByLabelText(label), { target: { files: [photo("front.png")] } });
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText("Could not upload front.png")).toBeTruthy();
    expect(page.api.callsTo("POST", "/api/files/upload")).toHaveLength(1);
  });

  it("keeps the first inline brand selectable after adding a second", async () => {
    let next = 30;
    const page = openEditor({
      api: (api) =>
        api.post("/api/retail/brands", (call) => ({ id: ++next, name: (call.body as { name: string }).name })),
    });
    for (const name of ["Mango", "Bershka"]) {
      await page.user.click(screen.getByRole("combobox", { name: "Brand" }));
      await page.user.type(screen.getByRole("combobox", { name: "Search brands" }), name + "{Enter}");
      await waitFor(() => expect(screen.getByRole("combobox", { name: "Brand" })).toHaveTextContent(name));
    }
    await page.user.click(screen.getByRole("combobox", { name: "Brand" }));
    expect(screen.getByRole("option", { name: "Mango" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Bershka" })).toBeTruthy();
  });
});
