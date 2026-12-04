/**
 * Product and variant photos in the Retail product editor: each file is sent
 * as its own multipart upload, wrong types and oversize files are refused
 * before anything is sent, and the per-product / per-variant limits hold.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../fakeApi";
import { JACKET } from "./retail-inventory-fixtures";
import { openEditor, SAVE, setField } from "./retail-product-editor-fixtures";

function photo(name: string, type = "image/png", size?: number): File {
  const file = new File(["img"], name, { type });
  if (size !== undefined) Object.defineProperty(file, "size", { value: size });
  return file;
}

function uploadedFiles(page: ReturnType<typeof openEditor>): Array<File | null> {
  return page.api
    .callsTo("POST", "/api/files/upload")
    .map((call) => (call.body as FormData).get("file") as File | null);
}

function pick(label: string, files: File[]) {
  fireEvent.change(screen.getByLabelText(label), { target: { files } });
}

describe("Retail product editor: photos", () => {
  it("uploads each product photo separately and saves their media URLs", async () => {
    let next = 40;
    const page = openEditor({
      api: (api) => {
        api.post("/api/files/upload", () => respond(201, { id: ++next }));
        api.post("/api/retail/products", { id: 5 });
      },
    });
    const files = [photo("front.png"), photo("back.webp", "image/webp")];
    pick("Product images", files);
    expect(await screen.findByText("2 images uploaded")).toBeTruthy();
    expect(uploadedFiles(page)).toEqual(files);
    expect(screen.getByAltText("Product photo 2").getAttribute("src")).toBe("/api/retail/media/42?v=2&size=thumb");
    expect(screen.getByText("Main")).toBeTruthy();

    await setField(page, "Item name *", "Coat");
    await setField(page, "Size *", "M");
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("POST", "/api/retail/products")).toHaveLength(1));
    expect(page.sent("POST", "/api/retail/products")[0]).toMatchObject({
      imageUrls: ["/api/retail/media/41", "/api/retail/media/42"],
    });
  });

  it.each([
    [
      "a file that is not an image",
      [photo("notes.txt", "text/plain")],
      "Unsupported image",
      "Use JPG, PNG, WEBP or GIF images.",
    ],
    [
      "a photo over 10 MB",
      [photo("huge.jpg", "image/jpeg", 11 * 1024 * 1024)],
      "Image too large",
      "huge.jpg is larger than 10 MB.",
    ],
  ])("refuses %s as a product photo without uploading", async (_case, files, title, description) => {
    const page = openEditor();
    pick("Product images", files);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText(description)).toBeTruthy();
    expect(page.writes()).toEqual([]);
  });

  it.each([
    [respond(500, { message: "Storage full" }), "Storage full"],
    [respond(200, {}), "Could not upload front.png"],
  ])("reports a failed product photo upload", async (reply, message) => {
    openEditor({ api: (api) => api.post("/api/files/upload", reply) });
    pick("Product images", [photo("front.png")]);
    expect(await screen.findByText("Image upload failed")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByAltText("Product photo 1")).toBeNull();
  });

  it("stops offering uploads once a product has eight photos", () => {
    const urls = Array.from({ length: 8 }, (_, index) => "/api/retail/media/" + (index + 1));
    openEditor({ product: { ...JACKET, imageUrls: urls } });
    expect((screen.getByLabelText("Product images") as HTMLInputElement).disabled).toBe(true);
  });

  it("uploads variant photos only into the free slots of that variant", async () => {
    let next = 60;
    const product = {
      ...JACKET,
      variants: [{ ...JACKET.variants[0], imageUrls: ["/api/retail/media/1", "/api/retail/media/2"] }],
    };
    const page = openEditor({
      product,
      api: (api) => {
        api.post("/api/files/upload", () => ({ id: ++next }));
        api.patch("/api/retail/products/:id", { id: 11 });
      },
    });
    const files = [photo("a.png"), photo("b.png"), photo("c.png")];
    pick("Variant images", files);
    expect(await screen.findByText("2 variant images uploaded")).toBeTruthy();
    expect(uploadedFiles(page)).toEqual(files.slice(0, 2));
    expect((screen.getByLabelText("Variant images") as HTMLInputElement).disabled).toBe(true);
    await page.user.click(screen.getByRole("button", { name: "Remove variant photo 1" }));
    await page.user.click(screen.getByRole("button", { name: SAVE.name }));
    await waitFor(() => expect(page.api.callsTo("PATCH", "/api/retail/products/11")).toHaveLength(1));
    const body = page.sent("PATCH", "/api/retail/products/11")[0] as { variants: Array<{ imageUrls: string[] }> };
    expect(body.variants[0].imageUrls).toEqual(["/api/retail/media/2", "/api/retail/media/61", "/api/retail/media/62"]);
  });

  it("uploads a single variant photo to a new variant", async () => {
    openEditor({ api: (api) => api.post("/api/files/upload", { id: 70 }) });
    pick("Variant images", [photo("v.gif", "image/gif")]);
    expect(await screen.findByText("Variant image uploaded")).toBeTruthy();
    expect(screen.getByAltText("Variant photo 1").getAttribute("src")).toBe("/api/retail/media/70?v=2&size=thumb");
  });

  it.each([
    ["not an image", [photo("x.txt", "text/plain")], "Unsupported image"],
    ["over 10 MB", [photo("big.png", "image/png", 10 * 1024 * 1024 + 1)], "Image too large"],
  ])("refuses a variant photo that is %s", async (_case, files, title) => {
    const page = openEditor();
    pick("Variant images", files);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(page.writes()).toEqual([]);
  });

  it("reports a failed variant photo upload", async () => {
    openEditor({ api: (api) => api.post("/api/files/upload", respond(413, { message: "Too big" })) });
    pick("Variant images", [photo("v.png")]);
    expect(await screen.findByText("Variant image upload failed")).toBeTruthy();
    expect(screen.getByText("Too big")).toBeTruthy();
  });
});
