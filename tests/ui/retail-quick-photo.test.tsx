import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RetailQuickPhotoButton } from "@/pages/retail/RetailQuickPhotoButton";
import { RetailPhotoCamera } from "@/pages/retail/RetailPhotoCamera";
import type { RetailProduct, RetailVariant } from "@/pages/retail/retailInventoryTypes";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  request: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/pages/retail/retailPhotoUpload", () => ({ uploadRetailPhoto: mocks.upload }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queryClient")>(),
  apiRequest: mocks.request,
  queryClient: { invalidateQueries: mocks.invalidate },
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

const red: RetailVariant = {
  id: 11, color: "Red", size: "M", barcode: "10001", sku: null,
  imageUrls: ["/api/retail/media/1"], cost: 1, sellingPrice: 10,
  quantity: 1, stocks: [], lowStockThreshold: 0, active: true,
};
const blue: RetailVariant = { ...red, id: 12, color: "Blue", size: "L", barcode: "10002", imageUrls: [] };
const product: RetailProduct = {
  id: 5, code: "P5", name: "Coat", category: "Jackets",
  brand: { id: 1, name: "Brand" }, imageUrls: [], active: true,
  variants: [red, blue], availableColors: ["Red", "Blue"], availableSizes: ["M", "L"],
  totalQuantity: 2, minSellingPrice: 10, maxSellingPrice: 10,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.upload.mockResolvedValue("/api/retail/media/42");
  mocks.request.mockResolvedValue(new Response("{}"));
  mocks.invalidate.mockResolvedValue(undefined);
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => "blob:retail-photo"),
    revokeObjectURL: vi.fn(),
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Retail inventory quick photos", () => {
  it("opens a separate camera/upload dialog and saves the selected exact variant as cover", async () => {
    render(<RetailQuickPhotoButton product={product} variants={[red, blue]} disabledReason={null} />);
    const camera = screen.getByRole("button", { name: "Add photo" });
    const anchor = screen.getByTestId("retail-photo-action");
    expect(anchor.contains(camera)).toBe(true);
    expect(anchor.classList.contains("absolute")).toBe(true);
    expect(anchor.classList.contains("top-2")).toBe(true);
    expect(anchor.classList.contains("right-2")).toBe(true);
    expect(camera.classList.contains("absolute")).toBe(false);
    fireEvent.click(camera);
    expect(screen.getByRole("button", { name: "Take photo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upload photo" })).toBeTruthy();
    expect(screen.getByLabelText("Capture variant photo").getAttribute("capture")).toBe("environment");
    fireEvent.change(screen.getByLabelText("Photo variant"), { target: { value: "12" } });
    const file = new File(["photo"], "coat.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Choose variant photo"), { target: { files: [file] } });
    expect((await screen.findByAltText("New product photo preview")).classList.contains("object-contain")).toBe(true);
    expect(mocks.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save photo" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("PATCH", "/api/retail/products/5", {
      appendPhoto: { variantId: 12, fileId: 42, makeMain: true },
    }));
    expect(mocks.upload).toHaveBeenCalledWith(file);
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledWith({ queryKey: ["retail-pos-items"] }));
  });

  it("uses a normal centered action for table and compact layouts", () => {
    render(<RetailQuickPhotoButton product={product} variants={[red]} disabledReason={null} placement="inline" />);
    const anchor = screen.getByTestId("retail-photo-action");
    expect(anchor.getAttribute("data-placement")).toBe("inline");
    expect(anchor.classList.contains("absolute")).toBe(false);
    expect(anchor.classList.contains("self-center")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Add photo" }));
    expect(screen.getByRole("button", { name: "Take photo" })).toBeTruthy();
  });

  it("blocks users without permission and variants at the photo limit", () => {
    const { rerender } = render(<RetailQuickPhotoButton product={product} variants={[red]} disabledReason="Read only" />);
    expect((screen.getByRole("button", { name: "Add photo" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<RetailQuickPhotoButton product={product} variants={[{ ...red, imageUrls: ["a", "b", "c", "d"] }]} disabledReason={null} />);
    expect((screen.getByRole("button", { name: "Add photo" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("stops the camera stream when the capture view closes", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    try {
      const { unmount } = render(<RetailPhotoCamera onCapture={vi.fn()} onFallback={vi.fn()} />);
      await waitFor(() => expect((screen.getByRole("button", { name: "Capture photo" }) as HTMLButtonElement).disabled).toBe(false));
      expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
      unmount();
      expect(stop).toHaveBeenCalled();
    } finally {
      if (descriptor) Object.defineProperty(navigator, "mediaDevices", descriptor);
      else Reflect.deleteProperty(navigator, "mediaDevices");
    }
  });
});
