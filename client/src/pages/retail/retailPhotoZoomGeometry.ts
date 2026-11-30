export interface PhotoSize {
  width: number;
  height: number;
}

export interface PhotoPoint {
  x: number;
  y: number;
}

export interface PhotoView extends PhotoPoint {
  scale: number;
}

export const FIT_PHOTO: PhotoView = { scale: 1, x: 0, y: 0 };
export const MAX_PHOTO_ZOOM = 3;

export function fitPhoto(viewport: PhotoSize, image: PhotoSize): PhotoSize {
  if (!image.width || !image.height || !viewport.width || !viewport.height) {
    return { width: 0, height: 0 };
  }
  const ratio = Math.min(
    Math.max(1, viewport.width - 24) / image.width,
    Math.max(1, viewport.height - 24) / image.height
  );
  return { width: image.width * ratio, height: image.height * ratio };
}

export function boundPhotoView(view: PhotoView, viewport: PhotoSize, fitted: PhotoSize): PhotoView {
  const scale = Math.max(1, Math.min(MAX_PHOTO_ZOOM, view.scale));
  if (scale === 1 || !fitted.width || !fitted.height) return FIT_PHOTO;
  const maxX = Math.max(0, (fitted.width * scale - viewport.width) / 2);
  const maxY = Math.max(0, (fitted.height * scale - viewport.height) / 2);
  return {
    scale,
    x: Math.max(-maxX, Math.min(maxX, view.x)),
    y: Math.max(-maxY, Math.min(maxY, view.y)),
  };
}

/** Keep the same point of the photo under the cursor or pinch midpoint. */
export function zoomPhoto(
  view: PhotoView,
  scale: number,
  anchor: PhotoPoint,
  movement: PhotoPoint,
  viewport: PhotoSize,
  fitted: PhotoSize
): PhotoView {
  const previous = boundPhotoView(view, viewport, fitted);
  const nextScale = Math.max(1, Math.min(MAX_PHOTO_ZOOM, scale));
  const ratio = nextScale / previous.scale;
  return boundPhotoView(
    {
      scale: nextScale,
      x: anchor.x + (previous.x - anchor.x) * ratio + movement.x,
      y: anchor.y + (previous.y - anchor.y) * ratio + movement.y,
    },
    viewport,
    fitted
  );
}
