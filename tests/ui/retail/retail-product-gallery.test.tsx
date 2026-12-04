/**
 * The product photo gallery opened from a Retail product page: browsing with
 * buttons, thumbnails and arrow keys, and the zoom viewer's zoom, pan and fit
 * controls. jsdom does no layout, so the viewer's size and the photo's natural
 * size are given as a browser would report them.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductImage } from "@/pages/retail/RetailProductImage";
import { JACKET, openInventory } from "./retail-inventory-fixtures";

const PHOTOS = {
  ...JACKET,
  imageUrls: ["/api/retail/media/1", "/api/retail/media/2"],
  variants: [{ ...JACKET.variants[0], imageUrls: ["/api/retail/media/3"] }],
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(824);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(624);
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(1600);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(1200);
});
afterEach(() => vi.restoreAllMocks());

async function openGallery() {
  const page = openInventory({
    route: "/retail/products/11",
    api: (api) => api.get("/api/retail/products/:id", PHOTOS),
  });
  const trigger = await screen.findByRole("button", { name: "View all photos of Zara · Linen Jacket" });
  expect(within(trigger).getByText("3")).toBeTruthy();
  await page.user.click(trigger);
  const gallery = within(await screen.findByTestId("retail-photo-gallery"));
  return { page, gallery };
}

function viewerImage(gallery: ReturnType<typeof within>) {
  return gallery.getByTestId("retail-photo-zoom-viewport").querySelector("img") as HTMLImageElement;
}

describe("Retail product photo gallery", () => {
  it("browses every product and variant photo with buttons, thumbnails and arrow keys", async () => {
    const { page, gallery } = await openGallery();
    expect(gallery.getByText("Photo 1 of 3. Use left and right arrow keys to browse.")).toBeTruthy();
    expect(viewerImage(gallery).getAttribute("src")).toBe("/api/retail/media/1?v=2");
    await page.user.click(gallery.getByRole("button", { name: "Next photo" }));
    expect(gallery.getByText(/Photo 2 of 3/)).toBeTruthy();
    await page.user.click(gallery.getByRole("button", { name: "Show photo 3 of 3" }));
    expect(viewerImage(gallery).getAttribute("src")).toBe("/api/retail/media/3?v=2");
    expect(gallery.getByRole("button", { name: "Show photo 3 of 3" }).getAttribute("aria-current")).toBe("true");
    fireEvent.keyDown(screen.getByTestId("retail-photo-gallery"), { key: "ArrowRight" });
    expect(gallery.getByText(/Photo 1 of 3/)).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("retail-photo-gallery"), { key: "ArrowLeft" });
    expect(gallery.getByText(/Photo 3 of 3/)).toBeTruthy();
    await page.user.click(gallery.getByRole("button", { name: "Previous photo" }));
    expect(gallery.getByText(/Photo 2 of 3/)).toBeTruthy();
    // Modified arrows are left to the browser.
    fireEvent.keyDown(screen.getByTestId("retail-photo-gallery"), { key: "ArrowRight", ctrlKey: true });
    expect(gallery.getByText(/Photo 2 of 3/)).toBeTruthy();
    expect(page.writes()).toEqual([]);
  });

  it("zooms with the buttons, keys, wheel and double-click, pans when zoomed and fits again", async () => {
    const { page, gallery } = await openGallery();
    const viewport = gallery.getByTestId("retail-photo-zoom-viewport");
    const level = () => gallery.getByLabelText("Zoom level").textContent;
    fireEvent.load(viewerImage(gallery));
    // A 1600×1200 photo fits a 800×600 area inside the 824×624 viewer.
    expect(viewerImage(gallery).style.width).toBe("800px");
    expect(viewerImage(gallery).style.height).toBe("600px");
    expect(level()).toBe("100%");
    expect((gallery.getByRole("button", { name: "Zoom out photo" }) as HTMLButtonElement).disabled).toBe(true);

    await page.user.click(gallery.getByRole("button", { name: "Zoom in photo" }));
    expect(level()).toBe("150%");
    fireEvent.keyDown(viewport, { key: "+" });
    expect(level()).toBe("200%");
    fireEvent.keyDown(viewport, { key: "ArrowLeft" });
    expect(viewerImage(gallery).style.transform).toBe("translate(64px, 0px) scale(2)");
    fireEvent.keyDown(viewport, { key: "ArrowUp" });
    expect(viewerImage(gallery).style.transform).toBe("translate(64px, 64px) scale(2)");
    fireEvent.pointerDown(viewport, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(viewport, { pointerId: 1, clientX: 130, clientY: 90 });
    fireEvent.pointerUp(viewport, { pointerId: 1 });
    expect(viewerImage(gallery).style.transform).toBe("translate(94px, 54px) scale(2)");
    expect(gallery.getByText("Drag to move the photo · Fit photo to reset")).toBeTruthy();
    fireEvent.keyDown(viewport, { key: "-" });
    expect(level()).toBe("150%");
    await page.user.click(gallery.getByRole("button", { name: "Zoom out photo" }));
    expect(level()).toBe("100%");

    fireEvent.doubleClick(viewport, { clientX: 0, clientY: 0 });
    expect(level()).toBe("200%");
    await page.user.click(gallery.getByRole("button", { name: "Fit photo" }));
    expect(level()).toBe("100%");
    fireEvent.wheel(viewport, { deltaY: -100, clientX: 0, clientY: 0 });
    expect(level()).toBe("122%");
    fireEvent.keyDown(viewport, { key: "0" });
    expect(level()).toBe("100%");
    expect(gallery.getByText("Scroll or pinch to zoom · Double-click to enlarge")).toBeTruthy();
  });

  it("pinches with two fingers to zoom", async () => {
    const { gallery } = await openGallery();
    const viewport = gallery.getByTestId("retail-photo-zoom-viewport");
    fireEvent.load(viewerImage(gallery));
    fireEvent.pointerDown(viewport, { pointerId: 1, pointerType: "touch", clientX: 100, clientY: 100 });
    fireEvent.pointerDown(viewport, { pointerId: 2, pointerType: "touch", clientX: 200, clientY: 100 });
    fireEvent.pointerMove(viewport, { pointerId: 2, clientX: 300, clientY: 100 });
    expect(gallery.getByLabelText("Zoom level").textContent).toBe("200%");
    fireEvent.pointerCancel(viewport, { pointerId: 1 });
    fireEvent.pointerCancel(viewport, { pointerId: 2 });
  });

  it("shows a placeholder when a photo cannot load", async () => {
    const { gallery } = await openGallery();
    fireEvent.error(viewerImage(gallery));
    expect(gallery.getByText("Photo unavailable")).toBeTruthy();
    expect((gallery.getByRole("button", { name: "Zoom in photo" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Retail product cover image", () => {
  it("falls back to the next photo, then to a placeholder, when photos fail to load", () => {
    render(<ProductImage product={PHOTOS} />);
    fireEvent.error(screen.getByRole("img", { name: "Linen Jacket" }));
    expect(screen.getByRole("img", { name: "Linen Jacket" }).getAttribute("src")).toBe(
      "/api/retail/media/2?v=2&size=thumb"
    );
    fireEvent.error(screen.getByRole("img", { name: "Linen Jacket" }));
    fireEvent.error(screen.getByRole("img", { name: "Linen Jacket" }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Linen Jacket (photo unavailable)")).toBeTruthy();
  });
});
