import { labelBannerCompanyScope } from "./labelBannerCompanyState";

// Bounded in-memory LRU, keyed by the exact immutable image + processing mode.
// Never persist unversioned network URLs (a replaced customer logo may have
// the same URL), and discard all cached artwork on a company/scope change.
const ARTWORK_CACHE_MAX_CHARS = 8 * 1024 * 1024;
const ARTWORK_CACHE_MAX_ENTRIES = 24;
let cacheScope: ReturnType<typeof labelBannerCompanyScope> | undefined;
let cachedChars = 0;
const artworkCache = new Map<string, string>();
/** A same-origin label image whose URL pins its version and company, or nothing. */
function versionedLabelUrl(source: string, companyId: number | null): string | undefined {
  try {
    const url = new URL(source, window.location.href);
    const pinned =
      url.origin === window.location.origin &&
      /^\/labels\/hmd-[^/]+\.jpg$/.test(url.pathname) &&
      /^\d+$/.test(url.searchParams.get("t") ?? "") &&
      companyId !== null &&
      url.searchParams.get("c") === String(companyId);
    return pinned ? url.href : undefined;
  } catch {
    return undefined; // An unversioned or malformed URL is not cacheable.
  }
}
function artworkKey(source: string, mode: string): string | undefined {
  const scope = labelBannerCompanyScope();
  if (scope !== cacheScope) {
    artworkCache.clear();
    cachedChars = 0;
    cacheScope = scope;
  }
  if (scope.transitioning || source.length > ARTWORK_CACHE_MAX_CHARS) return;
  if (source.startsWith("data:image/")) return mode + ":" + source;
  const href = versionedLabelUrl(source, scope.companyId);
  return href === undefined ? undefined : mode + ":" + href;
}
export function getCachedLabelArtwork(source: string, mode: string): string | undefined {
  const key = artworkKey(source, mode);
  const value = key ? artworkCache.get(key) : undefined;
  if (!key || value === undefined) return;
  artworkCache.delete(key);
  artworkCache.set(key, value);
  return value;
}
export function cacheLabelArtwork(source: string, mode: string, value: string): void {
  const key = artworkKey(source, mode);
  if (!key || key.length + value.length > ARTWORK_CACHE_MAX_CHARS) return;
  const previous = artworkCache.get(key);
  if (previous !== undefined) {
    cachedChars -= key.length + previous.length;
    artworkCache.delete(key);
  }
  artworkCache.set(key, value);
  cachedChars += key.length + value.length;
  while (artworkCache.size > ARTWORK_CACHE_MAX_ENTRIES || cachedChars > ARTWORK_CACHE_MAX_CHARS) {
    const oldest = artworkCache.keys().next().value;
    if (oldest === undefined) break;
    cachedChars -= oldest.length + (artworkCache.get(oldest)?.length ?? 0);
    artworkCache.delete(oldest);
  }
}

/** Convert a logo bitmap to black and white without changing its transparency.
 * Choose the darkest/lightest separation from the actual artwork, so pale
 * and dark banner colors retain their artwork contrast on thermal stock.
 */
export function monochromeBaleLogo(pixels: ImageData): void {
  const histogram = new Uint32Array(256);
  const data = pixels.data;
  const luminance = (i: number) => Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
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
    const mode = monochrome ? "trim-mono" : "trim-color";
    const localKey = mode + ":" + source;
    const cached = cache.get(localKey) ?? getCachedLabelArtwork(source, mode);
    if (cached !== undefined) {
      cache.set(localKey, cached);
      if (cached) img.src = cached;
      continue;
    }
    const remember = (value: string) => {
      cache.set(localKey, value);
      cacheLabelArtwork(source, mode, value);
    };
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
      let left = width,
        right = -1,
        top = height,
        bottom = -1;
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
      const inkWidth = right - left + 1,
        inkHeight = bottom - top + 1;
      // Only trim a clearly padded image, not a tightly framed logo.
      if (inkWidth < 12 || inkHeight < 12 || (inkWidth > width * 0.85 && inkHeight > height * 0.85)) {
        if (monochrome) {
          monochromeBaleLogo(image);
          ctx.putImageData(image, 0, 0);
          const result = canvas.toDataURL("image/png");
          remember(result);
          img.src = result;
        } else {
          remember("");
        }
        continue;
      }
      const pad = Math.max(1, Math.ceil(Math.max(inkWidth, inkHeight) * 0.025));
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
      const w = cropped.width,
        h = cropped.height;
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let read = 0,
        write = 0;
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
        const x = index % w,
          y = Math.floor(index / w);
        if (x > 0) visit(index - 1);
        if (x + 1 < w) visit(index + 1);
        if (y > 0) visit(index - w);
        if (y + 1 < h) visit(index + w);
      }
      if (monochrome) monochromeBaleLogo(pixels);
      output.putImageData(pixels, 0, 0);
      const result = cropped.toDataURL("image/png");
      remember(result);
      img.src = result;
    } catch {
      // Cross-origin/unsupported canvas: use the original unmodified artwork.
      cache.set(localKey, "");
    }
  }
}
