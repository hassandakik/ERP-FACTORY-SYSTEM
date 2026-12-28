type BannerImage = { mimeType: string; buffer: Buffer };

const MAX_CACHED_BYTES = 8 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 24;
const MIN_INPUT_BYTES = 64 * 1024;
const cache = new Map<string, Buffer | null>();
let cacheBytes = 0;
let active = false;

/** Delivery-only optimization. The uploaded original remains in the database.
 * Preserve dimensions, orientation, color profile and lossless pixel data.
 * Never queue CPU work behind other requests on the small Render instance. */
export async function losslessBannerForDelivery(image: BannerImage, version: string): Promise<BannerImage> {
  if (image.buffer.length < MIN_INPUT_BYTES || !["image/jpeg", "image/png"].includes(image.mimeType)) return image;
  if (cache.has(version)) {
    const cached = cache.get(version);
    return cached ? { mimeType: "image/webp", buffer: cached } : image;
  }
  if (active) return image;
  active = true;
  try {
    const smaller = await compressIfSmaller(image.buffer);
    remember(version, smaller);
    return smaller ? { mimeType: "image/webp", buffer: smaller } : image;
  } catch {
    // Unsupported, oversized or invalid input always keeps its original bytes.
    remember(version, null);
    return image;
  } finally {
    active = false;
  }
}

async function compressIfSmaller(buffer: Buffer): Promise<Buffer | null> {
  const { default: sharp } = await import("sharp");
  const input = sharp(buffer, { limitInputPixels: 8_000_000 });
  const metadata = await input.metadata();
  if ((metadata.pages ?? 1) > 1) return null;
  const result = await input.autoOrient().keepIccProfile().webp({ lossless: true, effort: 2 }).toBuffer();
  return result.length < buffer.length * 0.85 ? result : null;
}

function remember(version: string, image: Buffer | null): void {
  cache.set(version, image);
  cacheBytes += image?.length ?? 0;
  while (cache.size > MAX_CACHE_ENTRIES || cacheBytes > MAX_CACHED_BYTES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cacheBytes -= cache.get(oldest)?.length ?? 0;
    cache.delete(oldest);
  }
}
