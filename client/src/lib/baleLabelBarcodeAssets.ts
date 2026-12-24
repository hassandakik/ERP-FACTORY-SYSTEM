import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { labelBannerCompanyScope } from "./labelBannerCompanyState";

type Scope = ReturnType<typeof labelBannerCompanyScope>;
type Png = { data: string; width: number; height: number };
type Task = { url: string; promise: Promise<void>; done: () => void };
type State = {
  scope: Scope;
  cache: Map<string, Png>;
  chars: number;
  pending: Map<string, Task>;
  queue: Task[];
  active: number;
};
const MAX_CACHE_CHARS = 2 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 64;
const MAX_WARM_REFERENCES = 16;
const MAX_PENDING = 24;
const MAX_ACTIVE = 3;
let state: State | undefined;
function currentState(): State {
  const scope = labelBannerCompanyScope();
  if (state?.scope !== scope) {
    // Cancel not-yet-started requests from the old company. Already-loading
    // images can finish but cannot populate the new company's cache.
    for (const task of state?.queue ?? []) task.done();
    if (state) state.queue.length = 0;
    state = { scope, cache: new Map(), chars: 0, pending: new Map(), queue: [], active: 0 };
  }
  return state;
}
function immutableBarcodeUrl(source: string): string | undefined {
  try {
    const url = new URL(source, window.location.href);
    return url.origin === window.location.origin &&
      /^\/api\/barcode\/[^/]+$/.test(url.pathname) &&
      !url.search &&
      !url.hash
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
function usable(s: State): boolean {
  return s.scope === labelBannerCompanyScope() && !s.scope.transitioning && s.scope.companyId !== null;
}
function cachePng(s: State, url: string, png: Png) {
  if (!usable(s) || png.data.length > MAX_CACHE_CHARS) return;
  const old = s.cache.get(url);
  if (old) {
    s.chars -= old.data.length;
    s.cache.delete(url);
  }
  s.cache.set(url, png);
  s.chars += png.data.length;
  while (s.cache.size > MAX_CACHE_ENTRIES || s.chars > MAX_CACHE_CHARS) {
    const key = s.cache.keys().next().value;
    if (key === undefined) break;
    s.chars -= s.cache.get(key)?.data.length ?? 0;
    s.cache.delete(key);
  }
}

/** Cache only the SVG foreignObject's intermediate PNG. The final barcode is
 * always restored from the original loaded image with nearest-neighbor pixels. */
export function getCachedBarcodePng(source: string, width: number, height: number): string | undefined {
  const s = currentState(),
    url = immutableBarcodeUrl(source);
  if (!url || !usable(s)) return;
  const png = s.cache.get(url);
  if (!png || png.width !== width || png.height !== height) return;
  s.cache.delete(url);
  s.cache.set(url, png);
  return png.data;
}
export function cacheBarcodePng(source: string, width: number, height: number, data: string): void {
  const s = currentState(),
    url = immutableBarcodeUrl(source);
  if (url) cachePng(s, url, { data, width, height });
}

async function warmBarcode(s: State, url: string): Promise<void> {
  const image = new Image();
  try {
    // Use precisely the actual <img> URL and browser's Accept negotiation,
    // not a reconstructed barcode or a different PNG/SVG server format.
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Barcode warm-up timed out.")), 8000);
      image.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Barcode warm-up failed."));
      };
      image.src = url;
    });
    if (
      !usable(s) ||
      s.cache.has(url) ||
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth * image.naturalHeight > 8_000_000
    )
      return;
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(image, 0, 0);
      cachePng(s, url, { data: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } catch {
    // A failed speculative GET/decoder must never stop the real print or
    // synthesize a replacement barcode.
  } finally {
    image.onload = null;
    image.onerror = null;
  }
}
function pump(s: State): void {
  if (!usable(s)) {
    for (const task of s.queue.splice(0)) {
      s.pending.delete(task.url);
      task.done();
    }
    return;
  }
  while (usable(s) && s.active < MAX_ACTIVE && s.queue.length) {
    const task = s.queue.shift();
    if (!task) break;
    s.active++;
    void warmBarcode(s, task.url)
      .catch(() => undefined)
      .then(() => {
        s.active--;
        s.pending.delete(task.url);
        task.done();
        pump(s);
      });
  }
}

/** Warm a bounded prefix of exact, already-known refs while the existing
 * authoritative audit/preflight is running. No stock or allocation writes. */
export async function warmBaleBarcodeImages(references: readonly string[]): Promise<void> {
  const s = currentState();
  if (!usable(s)) return;
  const tasks: Promise<void>[] = [];
  const unique = Array.from(
    new Set(references.filter((ref) => typeof ref === "string" && !!ref && ref.length <= 128))
  ).slice(0, MAX_WARM_REFERENCES);
  for (const ref of unique) {
    const url = immutableBarcodeUrl(erpEndpoints.barcode(ref));
    if (!url || s.cache.has(url)) continue;
    const existing = s.pending.get(url);
    if (existing) {
      tasks.push(existing.promise);
      continue;
    }
    if (s.pending.size >= MAX_PENDING) break;
    let done!: () => void;
    const promise = new Promise<void>((resolve) => {
      done = resolve;
    });
    const task = { url, promise, done };
    s.pending.set(url, task);
    s.queue.push(task);
    tasks.push(promise);
  }
  pump(s);
  await Promise.all(tasks);
}
