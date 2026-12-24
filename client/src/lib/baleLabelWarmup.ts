import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { isDualPrinterMode, preloadQzTray, warmDualPrinterConnection } from "./zebraPrint";
import { getCachedLabelArtwork, trimBaleLabelArtwork } from "./baleLabelArtwork";
import {
  currentVersionedLabelBanners,
  isCurrentVersionedLabelBanner,
  prefetchVersionedLabelBanner,
} from "./labelHtmlHelpers";
import { warmBaleBarcodeImages } from "./baleLabelBarcodeAssets";

type Scope = ReturnType<typeof labelBannerCompanyScope>;
type BannerVersion = { slug: string; timestamp: number };
const MAX_WARM_BANNERS = 8;
const MAX_ARTWORK_ACTIVE = 2;
type ArtworkTask = { version: BannerVersion; key: string };
let artworkRun: { scope: Scope; queued: Set<string>; queue: ArtworkTask[]; active: number } | undefined;
function canWarm(scope: Scope): boolean {
  return scope === labelBannerCompanyScope() && !scope.transitioning && scope.companyId !== null && isDualPrinterMode();
}

/** Pure page warm-up: download the same-origin QZ SDK and the renderer chunk.
 * No connection, discovery, certificate dialog or printer request on mount. */
export function preloadLabelPrintEngine(): void {
  if (!isDualPrinterMode()) return;
  void preloadQzTray().catch(() => undefined);
  void import("./baleLabelPdf").catch(() => undefined);
}

async function prepareLogoVariant(source: string, monochrome: boolean, valid: () => boolean): Promise<void> {
  const mode = monochrome ? "trim-mono" : "trim-color";
  if (!valid() || getCachedLabelArtwork(source, mode) !== undefined) return;
  const container = document.createElement("section");
  if (monochrome) container.className = "sticker-page";
  const image = new Image();
  image.className = "brand-artwork";
  container.append(image);
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Artwork warm-up timed out.")), 8000);
      image.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Artwork warm-up failed."));
      };
      image.src = source;
    });
    if (valid()) trimBaleLabelArtwork(document, container);
  } catch {
    // Never cancel a real print just because speculative artwork failed.
  } finally {
    image.onload = null;
    image.onerror = null;
  }
}
async function warmVersion(scope: Scope, { slug, timestamp }: BannerVersion): Promise<void> {
  const valid = () => canWarm(scope) && isCurrentVersionedLabelBanner(slug, timestamp);
  if (!valid()) return;
  const source = await prefetchVersionedLabelBanner(slug, timestamp);
  if (!source || !valid()) return;
  // Same exact crop/monochrome engine used by the approved print rendering.
  // Process at most two banners concurrently, never guess an unversioned logo.
  await prepareLogoVariant(source, false, valid);
  await prepareLogoVariant(source, true, valid);
}
function pumpArtwork(run: NonNullable<typeof artworkRun>): void {
  if (!canWarm(run.scope)) {
    run.queue.length = 0;
    run.queued.clear();
    return;
  }
  while (run.active < MAX_ARTWORK_ACTIVE && run.queue.length) {
    const task = run.queue.shift();
    if (!task) break;
    run.active++;
    void warmVersion(run.scope, task.version)
      .catch(() => undefined)
      .then(() => {
        run.active--;
        run.queued.delete(task.key);
        pumpArtwork(run);
      });
  }
}

/** Called by actual factory print pages when their company-scoped palette is
 * already loaded. Only confirmed uploaded versions are prefetched. Fresh
 * branding is still revalidated at the moment of printing. */
export function warmFactoryLabelPrinting(versions: readonly BannerVersion[] = currentVersionedLabelBanners()): void {
  const scope = labelBannerCompanyScope();
  if (!canWarm(scope)) return;
  preloadLabelPrintEngine();
  if (artworkRun?.scope !== scope) artworkRun = { scope, queued: new Set(), queue: [], active: 0 };
  const run = artworkRun;
  for (const version of versions.slice(0, MAX_WARM_BANNERS)) {
    if (!isCurrentVersionedLabelBanner(version.slug, version.timestamp)) continue;
    const key = JSON.stringify([version.slug, version.timestamp]);
    if (run.queued.has(key) || run.queued.size >= MAX_WARM_BANNERS) continue;
    run.queued.add(key);
    run.queue.push({ version, key });
  }
  pumpArtwork(run);
}

/** Start device discovery plus exact-reference GET/image preparation at the
 * first explicit print action. This function performs no server writes and
 * never bypasses the later authoritative audit, routing or manual fallback. */
export function warmLabelPrintIntent(labels: readonly { referenceNumber: string }[] = []): void {
  const scope = labelBannerCompanyScope();
  if (!canWarm(scope)) return;
  preloadLabelPrintEngine();
  warmDualPrinterConnection();
  if (labels.length) void warmBaleBarcodeImages(labels.map((label) => label.referenceNumber)).catch(() => undefined);
}
