import { isRecord } from "@shared/typeGuards";
import { captureWorkspaceScroll, type ScrollRegionSnapshot } from "./workspace-scroll-snapshot";

type WorkspaceMode = "erp" | "factory" | "properties";

type ErpHistoryMeta = {
  version: 1;
  mode: WorkspaceMode;
  scope?: string;
  from: string | null;
  entryUrl: string;
  scrollTop: number;
  entryId?: string;
  regions?: ScrollRegionSnapshot[];
};

const ERP_HISTORY_STATE_KEY = "__erpNavigation";
const ERP_BACK_CONTROL_SELECTOR =
  '[data-testid="button-back"], [data-testid^="button-back-to-"], [data-testid^="button-"][data-testid$="-back"]';

let installCount = 0;
let workspaceScope: string | undefined;
let scopeGeneration = 0;
let nextEntryId = 0;
let trackFactory = false;
let originalPushState: History["pushState"] | null = null;
let originalReplaceState: History["replaceState"] | null = null;
let pendingScrollRestore: number | null = null;
let pendingRegions: ScrollRegionSnapshot[] | null = null;
let popstateHandler: ((event: PopStateEvent) => void) | null = null;
let legacyBackClickHandler: ((event: MouseEvent) => void) | null = null;

function currentRelativeUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function resolveRelativeUrl(url?: string | URL | null): string {
  if (url === undefined || url === null) return currentRelativeUrl();
  const resolved = new URL(String(url), window.location.href);
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

const WORKSPACE_MODES: readonly unknown[] = ["erp", "factory", "properties"];

function hasValidHeader(candidate: Record<string, unknown>): boolean {
  return candidate.version === 1 && WORKSPACE_MODES.includes(candidate.mode) && candidate.scope === workspaceScope;
}

function hasValidLocation(candidate: Record<string, unknown>): boolean {
  if (typeof candidate.entryUrl !== "string") return false;
  if (candidate.from !== null && typeof candidate.from !== "string") return false;
  return typeof candidate.scrollTop === "number" && Number.isFinite(candidate.scrollTop);
}

function readMeta(state: unknown = window.history.state): ErpHistoryMeta | null {
  if (!isRecord(state)) return null;
  const candidate = state[ERP_HISTORY_STATE_KEY];
  if (!isRecord(candidate)) return null;
  return hasValidHeader(candidate) && hasValidLocation(candidate) ? (candidate as ErpHistoryMeta) : null;
}

function withMeta(state: unknown, meta: ErpHistoryMeta): Record<string, unknown> {
  return {
    ...(isRecord(state) ? state : {}),
    [ERP_HISTORY_STATE_KEY]: meta,
  };
}

function getMainScrollTop(): number {
  const main = document.getElementById("main-content");
  return main instanceof HTMLElement ? main.scrollTop : 0;
}

function modeForUrl(url: string): WorkspaceMode {
  const path = url.split(/[?#]/)[0];
  if (/^\/factory(?:\/|$)/.test(path)) return "factory";
  if (/^\/properties(?:\/|$)/.test(path)) return "properties";
  return "erp";
}

function isTrackedMode(mode: WorkspaceMode): boolean {
  return mode === "erp" || (trackFactory && mode === "factory");
}

function currentMode(): WorkspaceMode {
  return modeForUrl(currentRelativeUrl());
}

function captureRegions(): ScrollRegionSnapshot[] | undefined {
  const main = document.getElementById("main-content");
  return main ? captureWorkspaceScroll(main) : undefined;
}

function persistCurrentEntryScroll(): void {
  if (!originalReplaceState || typeof window === "undefined") return;

  const existing = readMeta();
  const entryUrl = currentRelativeUrl();
  const meta: ErpHistoryMeta = {
    version: 1,
    mode: currentMode(),
    scope: workspaceScope,
    entryId: existing?.entryId ?? String(++nextEntryId),
    from: existing?.mode === currentMode() && existing.entryUrl === entryUrl ? existing.from : null,
    entryUrl,
    scrollTop: getMainScrollTop(),
    regions: captureRegions(),
  };

  originalReplaceState(withMeta(window.history.state, meta), "", entryUrl);
}

function markCurrentEntry(): void {
  if (!originalReplaceState || typeof window === "undefined") return;

  const existing = readMeta();
  const entryUrl = currentRelativeUrl();
  const meta: ErpHistoryMeta = {
    version: 1,
    mode: currentMode(),
    scope: workspaceScope,
    entryId: existing?.entryId ?? String(++nextEntryId),
    from: existing?.mode === currentMode() && existing.entryUrl === entryUrl ? existing.from : null,
    entryUrl,
    scrollTop: existing?.scrollTop ?? getMainScrollTop(),
    regions: existing?.regions,
  };

  originalReplaceState(withMeta(window.history.state, meta), "", entryUrl);
}

function trackedPushState(data: unknown, unused: string, url?: string | URL | null): void {
  pendingRegions = null;
  pendingScrollRestore = null;
  const origin = currentRelativeUrl();
  const originMeta = readMeta();
  persistCurrentEntryScroll();

  const entryUrl = resolveRelativeUrl(url);
  const mode = modeForUrl(entryUrl);
  const sameModeOrigin = originMeta?.entryUrl === origin && isTrackedMode(mode) && modeForUrl(origin) === mode;
  const meta: ErpHistoryMeta = {
    version: 1,
    mode,
    scope: workspaceScope,
    entryId: String(++nextEntryId),
    from: sameModeOrigin ? origin : null,
    entryUrl,
    scrollTop: 0,
  };

  originalPushState?.(withMeta(data, meta), unused, url);
}

function trackedReplaceState(data: unknown, unused: string, url?: string | URL | null): void {
  const existing = readMeta();
  const entryUrl = resolveRelativeUrl(url);
  const mode = modeForUrl(entryUrl);
  const sameMode = existing?.mode === mode ? existing : null;
  const meta: ErpHistoryMeta = {
    version: 1,
    mode,
    scope: workspaceScope,
    entryId: sameMode?.entryId ?? String(++nextEntryId),
    from: sameMode ? sameMode.from : null,
    entryUrl,
    scrollTop: getMainScrollTop(),
    regions: captureRegions(),
  };

  originalReplaceState?.(withMeta(data, meta), unused, url);
}

function handleTrackedPopState(event: PopStateEvent): void {
  const meta = readMeta(event.state);
  pendingScrollRestore =
    meta && meta.mode === currentMode() && isTrackedMode(meta.mode) ? Math.max(0, meta.scrollTop) : null;
  pendingRegions = pendingScrollRestore !== null && Array.isArray(meta?.regions) ? meta.regions : null;
}

function handleLegacyBackClick(event: MouseEvent): void {
  if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const backControl = target.closest(ERP_BACK_CONTROL_SELECTOR);
  if (!backControl || !canGoBackToPreviousErpLocation()) return;
  if (window.__escBackGuard?.()) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  goBackToPreviousErpLocation();
}

/**
 * Installs the workspace history tracker. Scoped installs enable Factory history.
 *
 * Every same-mode SPA push records the exact originating URL (including query/hash)
 * on the newly-created history entry. Before leaving a page we also persist
 * the main workspace scroll position on the current entry. This lets shared
 * Back controls use the browser history entry first, while deterministic
 * parent-route mappings remain available as a deep-link/refresh fallback.
 *
 * A capture listener also covers older ERP and Factory pages that render their own Back
 * button instead of using PageHeader/useBackToParent. When a tracked previous
 * workspace entry exists, those controls are upgraded to the same exact-history
 * behavior without relying on every individual page to be patched forever.
 */
export function installErpNavigationHistory(scope?: string): () => void {
  if (typeof window === "undefined") return () => {};

  installCount += 1;
  if (installCount > 1) {
    markCurrentEntry();
    return () => {
      installCount = Math.max(0, installCount - 1);
    };
  }

  workspaceScope = scope === undefined ? undefined : `${scope}:${++scopeGeneration}:${Date.now()}`;
  trackFactory = scope !== undefined;
  originalPushState = window.history.pushState.bind(window.history);
  originalReplaceState = window.history.replaceState.bind(window.history);
  markCurrentEntry();

  window.history.pushState = trackedPushState;
  window.history.replaceState = trackedReplaceState;
  popstateHandler = handleTrackedPopState;
  window.addEventListener("popstate", popstateHandler);
  legacyBackClickHandler = handleLegacyBackClick;
  window.addEventListener("click", legacyBackClickHandler, true);

  return () => {
    installCount = Math.max(0, installCount - 1);
    if (installCount > 0) return;

    if (popstateHandler) {
      window.removeEventListener("popstate", popstateHandler);
      popstateHandler = null;
    }
    if (legacyBackClickHandler) {
      window.removeEventListener("click", legacyBackClickHandler, true);
      legacyBackClickHandler = null;
    }
    if (originalPushState) window.history.pushState = originalPushState;
    if (originalReplaceState) window.history.replaceState = originalReplaceState;

    originalPushState = null;
    originalReplaceState = null;
    pendingScrollRestore = null;
    pendingRegions = null;
    workspaceScope = undefined;
    trackFactory = false;
  };
}

/** True when the current history entry was pushed from another same-mode URL. */
export function canGoBackToPreviousErpLocation(): boolean {
  if (typeof window === "undefined" || !originalPushState || !isTrackedMode(currentMode())) return false;
  const meta = readMeta();
  return (
    !!meta?.from &&
    meta.mode === currentMode() &&
    modeForUrl(meta.from) === meta.mode &&
    meta.entryUrl === currentRelativeUrl() &&
    window.history.length > 1
  );
}

/**
 * Goes back to the exact prior workspace history entry when one is known.
 * Returns false when the page was opened directly/refreshed, allowing callers
 * to use the deterministic parent-route registry as a safe fallback.
 */
export function goBackToPreviousErpLocation(): boolean {
  if (!canGoBackToPreviousErpLocation()) return false;
  persistCurrentEntryScroll();
  window.history.back();
  return true;
}

/** Returns a one-shot scroll position captured for a workspace browser Back/Forward navigation. */
export function consumeErpScrollRestore(): number | null {
  const value = pendingScrollRestore;
  pendingScrollRestore = null;
  return value;
}

/** Opaque key for browsing-only state. Never reuse across company sessions. */
export function getWorkspaceHistoryEntryKey(): string | null {
  if (typeof window === "undefined" || !workspaceScope || !isTrackedMode(currentMode())) return null;
  const meta = readMeta();
  if (!meta?.entryId || meta.entryUrl !== currentRelativeUrl()) return null;
  return `${workspaceScope}:${meta.entryId}`;
}

/** One-shot nested scroll snapshot for the destination history entry. */
export function consumeWorkspaceScrollRegions(): ScrollRegionSnapshot[] | null {
  const value = pendingRegions;
  pendingRegions = null;
  return value;
}
