/** Convert a logo bitmap to black and white without changing its transparency.
 * Choose the darkest/lightest separation from the actual artwork, so pale
 * and dark banner colors retain their artwork contrast on thermal stock.
 */
export function monochromeBaleLogo(pixels: ImageData): void {
  const histogram = new Uint32Array(256);
  const data = pixels.data;
  const luminance = (i: number) => Math.round(.299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2]);
  let count = 0;
  let total = 0;
  let transparent = false;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) {
      transparent = true;
      continue;
    }
    const gray = luminance(i);
    histogram[gray]++;
    total += gray;
    count++;
  }
  let threshold = 245;
  let darkCount = 0;
  let darkSum = 0;
  let best = 0;
  for (let gray = 0; gray < 255; gray++) {
    darkCount += histogram[gray];
    darkSum += gray * histogram[gray];
    const lightCount = count - darkCount;
    if (!darkCount || !lightCount) continue;
    const contrast = darkSum / darkCount - (total - darkSum) / lightCount;
    const score = darkCount * lightCount * contrast * contrast;
    if (score > best) {
      best = score;
      threshold = gray;
    }
  }
  // White single-color artwork on transparent stock also needs black ink.
  if (transparent && count && total / count > 245 && best < count * count * 100) threshold = 255;
  for (let i = 0; i < data.length; i += 4) {
    const ink = luminance(i) <= threshold ? 0 : 255;
    data[i] = data[i + 1] = data[i + 2] = ink;
  }
}

/**
 * Remove only exterior empty white/transparent padding from uploaded banner
 * artwork. Older wide A4 banners may contain a small centered circular logo.
 * Never rewrite the upload or process a barcode; an untrimmable image is kept.
 */
export function trimBaleLabelArtwork(doc: Document): void {
  const cache = new Map<string, string>();
  for (const img of Array.from(doc.querySelectorAll<HTMLImageElement>("img.brand-artwork"))) {
    if (!img.complete || !img.naturalWidth || !img.naturalHeight || img.dataset.trimmed) continue;
    img.dataset.trimmed = "true";
    const source = img.src;
    const monochrome = Boolean(img.closest(".sticker-page"));
    if (cache.has(source)) {
      const cropped = cache.get(source);
      if (cropped) img.src = cropped;
      continue;
    }
    try {
      const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = doc.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) continue;
      ctx.drawImage(img, 0, 0, width, height);
      const image = ctx.getImageData(0, 0, width, height);
      const { data } = image;
      const blank = (i: number) => data[i + 3] < 16 || (data[i] >= 244 && data[i + 1] >= 244 && data[i + 2] >= 244);
      let left = width, right = -1, top = height, bottom = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!blank((y * width + x) * 4)) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
      }
      const inkWidth = right - left + 1, inkHeight = bottom - top + 1;
      // Only trim a clearly padded image, not a tightly framed logo.
      if (inkWidth < 12 || inkHeight < 12 || (inkWidth > width * .85 && inkHeight > height * .85)) {
        if (monochrome) {
          monochromeBaleLogo(image);
          ctx.putImageData(image, 0, 0);
          const result = canvas.toDataURL("image/png");
          cache.set(source, result);
          img.src = result;
        } else {
          cache.set(source, "");
        }
        continue;
      }
      const pad = Math.max(1, Math.ceil(Math.max(inkWidth, inkHeight) * .025));
      left = Math.max(0, left - pad);
      right = Math.min(width - 1, right + pad);
      top = Math.max(0, top - pad);
      bottom = Math.min(height - 1, bottom + pad);
      const cropped = doc.createElement("canvas");
      cropped.width = right - left + 1;
      cropped.height = bottom - top + 1;
      const output = cropped.getContext("2d");
      if (!output) continue;
      output.drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
      // Clear only the exterior near-white background connected to the outer
      // border; keep white details enclosed inside the logo itself.
      const pixels = output.getImageData(0, 0, cropped.width, cropped.height);
      const w = cropped.width, h = cropped.height;
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let read = 0, write = 0;
      const visit = (index: number) => {
        if (visited[index]) return;
        visited[index] = 1;
        const i = index * 4;
        const d = pixels.data;
        if (d[i + 3] < 16 || (d[i] >= 244 && d[i + 1] >= 244 && d[i + 2] >= 244)) {
          d[i + 3] = 0;
          queue[write++] = index;
        }
      };
      for (let x = 0; x < w; x++) {
        visit(x);
        visit((h - 1) * w + x);
      }
      for (let y = 0; y < h; y++) {
        visit(y * w);
        visit(y * w + w - 1);
      }
      while (read < write) {
        const index = queue[read++];
        const x = index % w, y = Math.floor(index / w);
        if (x > 0) visit(index - 1);
        if (x + 1 < w) visit(index + 1);
        if (y > 0) visit(index - w);
        if (y + 1 < h) visit(index + w);
      }
      if (monochrome) monochromeBaleLogo(pixels);
      output.putImageData(pixels, 0, 0);
      const result = cropped.toDataURL("image/png");
      cache.set(source, result);
      img.src = result;
    } catch {
      // Cross-origin/unsupported canvas: use the original unmodified artwork.
      cache.set(source, "");
    }
  }
}
