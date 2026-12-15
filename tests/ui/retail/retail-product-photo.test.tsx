/**
 * Adding a photo to a variant straight from the inventory card: the exact
 * multipart upload and the PATCH that attaches it, large phone photos shrunk
 * before upload, the live webcam capture, and every refusal on the way.
 * Only browser features jsdom lacks are stood in for: object URLs, image
 * bitmaps, canvas encoding and the camera.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { respond } from "../fakeApi";
import { findCard, openInventory } from "./retail-inventory-fixtures";

beforeEach(() => {
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, { createObjectURL: () => "blob:preview", revokeObjectURL: () => undefined })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

/** Canvas encoding as a browser would do it: a JPEG blob of the drawn image. */
function stubCanvas(blob: Blob | null = new Blob(["jpeg"], { type: "image/jpeg" })) {
  const drawImage = vi.fn();
  // The photo resize only draws the image; the spy records each draw.
  const context = {
    drawImage(...args: unknown[]) {
      drawImage(...args);
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, done) {
    done(blob);
  });
  return drawImage;
}

async function openPhotoDialog(page: ReturnType<typeof openInventory>) {
  await page.user.click((await findCard("Linen Jacket")).getByRole("button", { name: "Add photo" }));
  return within(await screen.findByTestId("retail-quick-photo-dialog"));
}

function choosePhoto(file: File, label = "Choose variant photo") {
  fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } });
}

describe("Retail quick variant photo", () => {
  it("uploads the photo as multipart form data and attaches it to the chosen variant", async () => {
    const page = openInventory({
      api: (api) => {
        api.post("/api/files/upload", respond(201, { id: 55 }));
        api.patch("/api/retail/products/:id", { ok: true });
      },
    });
    const dialog = await openPhotoDialog(page);
    expect(dialog.getByText("Zara · Jackets")).toBeTruthy();
    const select = dialog.getByRole("combobox", { name: "Photo variant" }) as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.text)).toEqual(["Black / M (0/4)", "Black / L (0/4)"]);
    await page.user.selectOptions(select, "102");
    const file = new File(["small"], "jacket.png", { type: "image/png" });
    choosePhoto(file);
    expect(await dialog.findByAltText("New product photo preview")).toBeTruthy();
    await page.user.click(dialog.getByRole("checkbox", { name: "Use as main variant photo" }));
    await page.user.click(dialog.getByRole("button", { name: "Save photo" }));

    expect(await screen.findByText("Photo added")).toBeTruthy();
    const upload = page.api.callsTo("POST", "/api/files/upload");
    expect(upload).toHaveLength(1);
    expect((upload[0].body as FormData).get("file")).toBe(file);
    expect(page.sent("PATCH", "/api/retail/products/11")).toEqual([
      { appendPhoto: { variantId: 102, fileId: 55, makeMain: false } },
    ]);
    await waitFor(() => expect(screen.queryByTestId("retail-quick-photo-dialog")).toBeNull());
  });

  it("shrinks a large phone photo to a 1600px JPEG before uploading it", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 4000, height: 3000, close }))
    );
    const drawImage = stubCanvas();
    const page = openInventory({
      api: (api) => {
        api.post("/api/files/upload", { id: 56 });
        api.patch("/api/retail/products/:id", { ok: true });
      },
    });
    const dialog = await openPhotoDialog(page);
    choosePhoto(new File(["raw"], "IMG_0001.HEIC.png", { type: "image/png" }));
    await page.user.click(dialog.getByRole("button", { name: "Save photo" }));
    expect(await screen.findByText("Photo added")).toBeTruthy();
    const sent = (page.api.callsTo("POST", "/api/files/upload")[0].body as FormData).get("file") as File;
    expect([sent.name, sent.type]).toEqual(["IMG_0001.HEIC.jpg", "image/jpeg"]);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200);
    expect(close).toHaveBeenCalled();
    expect(page.sent("PATCH", "/api/retail/products/11")).toEqual([
      { appendPhoto: { variantId: 101, fileId: 56, makeMain: true } },
    ]);
  });

  it("refuses a file that is not an image without uploading", async () => {
    const page = openInventory();
    const dialog = await openPhotoDialog(page);
    choosePhoto(new File(["%PDF"], "invoice.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Choose an image file")).toBeTruthy();
    expect((dialog.getByRole("button", { name: "Save photo" }) as HTMLButtonElement).disabled).toBe(true);
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
  });

  it.each([
    ["the upload fails", respond(507, { message: "Storage full" }), { ok: true }, "Storage full"],
    ["the upload returns no file", respond(200, {}), { ok: true }, "Could not upload jacket.png"],
    [
      "the product refuses the photo",
      { id: 57 },
      respond(409, { message: "Variant photo limit reached" }),
      "Variant photo limit reached",
    ],
  ])("keeps the dialog open when %s", async (_case, upload, patch, message) => {
    const page = openInventory({
      api: (api) => {
        api.post("/api/files/upload", upload);
        api.patch("/api/retail/products/:id", patch);
      },
    });
    const dialog = await openPhotoDialog(page);
    choosePhoto(new File(["small"], "jacket.png", { type: "image/png" }));
    await page.user.click(dialog.getByRole("button", { name: "Save photo" }));
    expect(await screen.findByText("Could not add photo")).toBeTruthy();
    expect(screen.getByText(new RegExp(message))).toBeTruthy();
    expect(screen.getByTestId("retail-quick-photo-dialog")).toBeTruthy();
  });

  it("captures a photo from the webcam and saves it", async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(1920);
    vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(1080);
    const drawImage = stubCanvas();
    const page = openInventory({
      api: (api) => {
        api.post("/api/files/upload", { id: 58 });
        api.patch("/api/retail/products/:id", { ok: true });
      },
    });
    const dialog = await openPhotoDialog(page);
    await page.user.click(dialog.getByRole("button", { name: "Use webcam" }));
    const capture = dialog.getByRole("button", { name: "Capture photo" }) as HTMLButtonElement;
    await waitFor(() => expect(capture.disabled).toBe(false));
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } },
      audio: false,
    });
    await page.user.click(capture);
    expect(await dialog.findByAltText("New product photo preview")).toBeTruthy();
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 900);
    expect(stop).toHaveBeenCalled();
    await page.user.click(dialog.getByRole("button", { name: "Save photo" }));
    expect(await screen.findByText("Photo added")).toBeTruthy();
    const sent = (page.api.callsTo("POST", "/api/files/upload")[0].body as FormData).get("file") as File;
    expect([sent.name, sent.type]).toEqual(["retail-camera.jpg", "image/jpeg"]);
  });

  it("falls back to the device camera when webcam access is denied", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => {
          throw new DOMException("denied", "NotAllowedError");
        }),
      },
    });
    const page = openInventory();
    const dialog = await openPhotoDialog(page);
    await page.user.click(dialog.getByRole("button", { name: "Use webcam" }));
    expect(
      await dialog.findByText("Camera is unavailable or permission was denied. You can still upload a photo.")
    ).toBeTruthy();
    const native = screen.getByLabelText("Capture variant photo") as HTMLInputElement;
    const openNative = vi.spyOn(native, "click").mockImplementation(() => undefined);
    await page.user.click(dialog.getByRole("button", { name: "Use device camera or file" }));
    expect(openNative).toHaveBeenCalledTimes(1);
    expect(dialog.queryByLabelText("Live product camera")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("stops the webcam when the page is hidden and reports a failed capture", async () => {
    const stop = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop }] })) },
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(640);
    vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(480);
    stubCanvas(null);
    const page = openInventory();
    const dialog = await openPhotoDialog(page);
    await page.user.click(dialog.getByRole("button", { name: "Use webcam" }));
    const capture = dialog.getByRole("button", { name: "Capture photo" }) as HTMLButtonElement;
    await waitFor(() => expect(capture.disabled).toBe(false));
    await page.user.click(capture);
    expect(await dialog.findByText("Could not capture photo. Try again or upload one.")).toBeTruthy();
    fireEvent(window, new Event("pagehide"));
    expect(await dialog.findByText("Camera stopped. Take another photo or upload one.")).toBeTruthy();
    expect(stop).toHaveBeenCalled();
  });
});
