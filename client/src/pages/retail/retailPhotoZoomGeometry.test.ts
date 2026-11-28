import { describe, expect, it } from "vitest";
import { boundPhotoView, fitPhoto, FIT_PHOTO, zoomPhoto } from "./retailPhotoZoomGeometry";

const viewport = { width: 1000, height: 600 };
const center = { x: 0, y: 0 };

describe("retail photo zoom geometry", () => {
  it("fits large portrait and landscape photos completely without distorting them", () => {
    expect(fitPhoto(viewport, { width: 4000, height: 6000 })).toEqual({ width: 384, height: 576 });
    const landscape = fitPhoto(viewport, { width: 6000, height: 4000 });
    expect(landscape.width).toBeCloseTo(864);
    expect(landscape.height).toBeCloseTo(576);
  });

  it("zooms relative to the fitted photo, not its original pixel dimensions", () => {
    const fitted = fitPhoto(viewport, { width: 4000, height: 6000 });
    expect(zoomPhoto(FIT_PHOTO, 1.5, center, center, viewport, fitted)).toEqual({ scale: 1.5, x: 0, y: 0 });
    expect(zoomPhoto(FIT_PHOTO, 20, center, center, viewport, fitted).scale).toBe(3);
  });

  it("clamps dragging to the image edges and keeps narrow images centered", () => {
    const fitted = fitPhoto(viewport, { width: 4000, height: 6000 });
    expect(boundPhotoView({ scale: 2, x: 1000, y: -1000 }, viewport, fitted)).toEqual({ scale: 2, x: 0, y: -276 });
    expect(boundPhotoView({ scale: 3, x: 1000, y: -1000 }, viewport, fitted)).toEqual({ scale: 3, x: 76, y: -564 });
  });

  it("keeps the point under the cursor while zooming and centers on fit", () => {
    const fitted = fitPhoto(viewport, { width: 6000, height: 4000 });
    const zoomed = zoomPhoto(FIT_PHOTO, 2, { x: 150, y: 80 }, center, viewport, fitted);
    expect(zoomed).toEqual({ scale: 2, x: -150, y: -80 });
    expect(zoomPhoto(zoomed, 1, { x: 150, y: 80 }, center, viewport, fitted)).toEqual(FIT_PHOTO);
  });

  it("supports pinch midpoint movement and re-bounds after resizing", () => {
    const fitted = fitPhoto(viewport, { width: 6000, height: 4000 });
    expect(zoomPhoto(FIT_PHOTO, 2, center, { x: 30, y: -40 }, viewport, fitted)).toEqual({ scale: 2, x: 30, y: -40 });
    const phone = { width: 320, height: 480 };
    const portrait = fitPhoto(phone, { width: 3000, height: 6000 });
    expect(boundPhotoView({ scale: 2, x: 2000, y: 2000 }, phone, portrait)).toEqual({ scale: 2, x: 68, y: 216 });
  });

  it("does not zoom an unloaded photo", () => {
    expect(boundPhotoView({ scale: 3, x: 100, y: 100 }, viewport, { width: 0, height: 0 })).toEqual(FIT_PHOTO);
  });
});
