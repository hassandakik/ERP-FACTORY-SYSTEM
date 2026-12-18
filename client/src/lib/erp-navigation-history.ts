import { listenForSystemBack } from "./system-back";
import { clearViewFields, pruneForward } from "./workspace-memory";
import { backInterruption, createBackTraversal, listenForGuardedBack } from "./workspace-back";
import { isRecord } from "@shared/typeGuards";
import {
  captureRegions,
  currentRelativeUrl,
  ERP_BACK_CONTROL_SELECTOR,
  ERP_HISTORY_STATE_KEY,
  type ErpHistoryMeta,
  getMainScrollTop,
  modeForUrl,
  resolveRelativeUrl,
  type WorkspaceMode,
  withMeta,
} from "./erp-navigation-history-meta";
import { setPendingRegions } from "./consumeWorkspaceScrollRegions";
export { consumeWorkspaceScrollRegions } from "./consumeWorkspaceScrollRegions";

const traversal = createBackTraversal();
let tracker: { scope?: string; owners: number; stop: () => void } | undefined;
let workspaceScope: string | undefined;
let nextEntryId = 0;
let documentId: string | undefined;
// A second keydown before popstate still sees the departing entry.
let departingEntry: string | null = null;
let originalPushState: History["pushState"] | null = null;
let originalReplaceState: History["replaceState"] | null = null;
let pendingScrollRestore: number | null = null;
const WORKSPACE_MODES: readonly unknown[] = ["erp", "factory", "properties", "retail", "pos"];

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

export function hasScopedWorkspaceHistory(): boolean {
  return workspaceScope !== undefined;
}

function isTrackedMode(mode: WorkspaceMode): boolean {
  return hasScopedWorkspaceHistory() || mode === "erp";
}

function currentMode(): WorkspaceMode {
  return modeForUrl(currentRelativeUrl());
}

// Carry only the browser stack position across an in-document company
// switch. Never restore another workspace's path, form or scroll snapshot.
function documentDepth(state: unknown): number | undefined {
  if (!documentId || !isRecord(state)) return;
  const meta = state[ERP_HISTORY_STATE_KEY];
  if (!isRecord(meta) || meta.documentId !== documentId || typeof meta.depth !== "number") return;
  return Number.isSafeInteger(meta.depth) ? meta.depth : undefined;
}

function markCurrentEntry(capture = false): void {
  if (!originalReplaceState || typeof window === "undefined") return;

  const existing = readMeta();
  const entryUrl = currentRelativeUrl();
  const meta: ErpHistoryMeta = {
    version: 1,
    mode: currentMode(),
    scope: workspaceScope,
    documentId,
    depth: documentDepth(window.history.state) ?? 0,
    entryId: existing?.entryId ?? String(++nextEntryId),
    from: existing?.mode === currentMode() && existing.entryUrl === entryUrl ? existing.from : null,
    entryUrl,
    scrollTop: capture ? getMainScrollTop() : (existing?.scrollTop ?? getMainScrollTop()),
    regions: capture ? captureRegions() : existing?.regions,
  };

  originalReplaceState.call(window.history, withMeta(window.history.state, meta), "", entryUrl);
  traversal.remember(meta);
}

// Wouter passes null for a stateless link. Explicit state (including {})
// requests an independent visit even when the URL is identical.
function repeatsCurrentVisit(data: unknown, url?: string | URL | null): boolean {
  if (data !== null || !workspaceScope || url == null) return false;
  return (
    readMeta()?.entryUrl === currentRelativeUrl() &&
    new URL(String(url), window.location.href).href === window.location.href
  );
}

function clearPendingScroll() {
  setPendingRegions(null);
  pendingScrollRestore = null;
}

function trackedPushState(data: unknown, unused: string, url?: string | URL | null): void {
  if (repeatsCurrentVisit(data, url)) return;
  clearPendingScroll();
  const origin = currentRelativeUrl();
  const originMeta = readMeta();
  markCurrentEntry(true);

  const entryUrl = resolveRelativeUrl(url);
  const mode = modeForUrl(entryUrl);
  const linked = originMeta?.entryUrl === origin && isTrackedMode(mode) && isTrackedMode(originMeta.mode);
  const meta: ErpHistoryMeta = {
    version: 1,
    mode,
    scope: workspaceScope,
    documentId,
    entryId: String(++nextEntryId),
    depth: (documentDepth(window.history.state) ?? 0) + 1,
    from: linked ? origin : null,
    entryUrl,
    scrollTop: 0,
  };

  originalPushState?.call(window.history, withMeta(data, meta), unused, url);
  traversal.remember(meta);
  pruneForward(workspaceScope, originMeta?.entryId, meta.entryId);
}

function trackedReplaceState(data: unknown, unused: string, url?: string | URL | null): void {
  const existing = readMeta();
  const entryUrl = resolveRelativeUrl(url);
  const mode = modeForUrl(entryUrl);
  if (entryUrl !== currentRelativeUrl()) clearPendingScroll();
  const previous = existing?.entryUrl === currentRelativeUrl() && isTrackedMode(mode) ? existing : null;
  const meta: ErpHistoryMeta = {
    version: 1,
    mode,
    scope: workspaceScope,
    documentId,
    entryId: previous?.entryId ?? String(++nextEntryId),
    depth: documentDepth(window.history.state) ?? 0,
    from: previous?.from ?? null,
    entryUrl,
    scrollTop: getMainScrollTop(),
    regions: captureRegions(),
  };

  originalReplaceState?.call(window.history, withMeta(data, meta), unused, url);
  traversal.remember(meta);
}

function restoreTop(meta: ErpHistoryMeta | null) {
  if (meta?.entryUrl !== currentRelativeUrl() || meta.mode !== currentMode()) return null;
  return isTrackedMode(meta.mode) ? Math.max(0, meta.scrollTop) : null;
}

function handleTrackedPopState(event: PopStateEvent): void {
  const meta = readMeta(event.state);
  if (traversal.intercept(event, meta, departingEntry !== null, documentDepth(event.state))) return;
  traversal.remember(meta);
  departingEntry = null;
  pendingScrollRestore = restoreTop(meta);
  setPendingRegions(pendingScrollRestore !== null && Array.isArray(meta?.regions) ? meta.regions : null);
}

function unmodifiedClick(event: MouseEvent) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

function handleLegacyBackClick(event: MouseEvent): void {
  if (!unmodifiedClick(event)) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const backControl = target.closest(ERP_BACK_CONTROL_SELECTOR);
  if (!backControl || backControl.matches(":disabled, [aria-disabled=true]")) return;
  if (!canGoBackToPreviousErpLocation()) return;
  if (backControl.closest('[role="dialog"], [role="alertdialog"], dialog[open]')) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  requestWorkspaceBack();
}

/**
 * Installs the workspace history tracker. A scoped install spans all authenticated modes.
 *
 * Every tracked SPA push records the exact originating URL (including query/hash)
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
  if (typeof window === "undefined")
    return () => {
      // Server render: no history listeners were installed, so there is nothing to remove.
    };

  if (tracker && tracker.scope !== scope) {
    tracker.stop();
    tracker = undefined;
  }
  tracker ??= { scope, owners: 0, stop: startTracker(scope) };
  const active = tracker;
  active.owners++;
  let released = false;
  return () => {
    if (released || active !== tracker) return;
    released = true;
    active.owners--;
    if (!active.owners) {
      tracker = undefined;
      active.stop();
    }
  };
}

function startTracker(scope?: string) {
  if (scope !== undefined) documentId ??= crypto.getRandomValues(new Uint32Array(4)).join("-");
  workspaceScope = scope === undefined ? undefined : `${scope}:${crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
  originalPushState = window.history.pushState;
  originalReplaceState = window.history.replaceState;
  markCurrentEntry();
  const stopBack = listenForSystemBack(requestWorkspaceBack);
  const stopGuard = listenForGuardedBack(
    () => !departingEntry && !traversal.pending() && canGoBackToPreviousErpLocation()
  );

  window.history.pushState = trackedPushState;
  window.history.replaceState = trackedReplaceState;
  window.addEventListener("popstate", handleTrackedPopState, true);
  window.addEventListener("hashchange", traversal.guardHash, true);
  window.addEventListener("click", handleLegacyBackClick, true);

  return () => {
    window.removeEventListener("popstate", handleTrackedPopState, true);
    window.removeEventListener("click", handleLegacyBackClick, true);
    if (originalPushState) window.history.pushState = originalPushState;
    if (originalReplaceState) window.history.replaceState = originalReplaceState;

    originalPushState = null;
    originalReplaceState = null;
    clearPendingScroll();
    departingEntry = null;
    stopBack();
    stopGuard();
    window.removeEventListener("hashchange", traversal.guardHash, true);
    traversal.remember(null);
    clearViewFields();
    workspaceScope = undefined;
  };
}

/** True when the current history entry was pushed from another tracked URL. */
export function canGoBackToPreviousErpLocation(): boolean {
  if (typeof window === "undefined" || !originalPushState || !isTrackedMode(currentMode())) return false;
  const meta = readMeta();
  return (
    !!meta?.from &&
    meta.mode === currentMode() &&
    isTrackedMode(modeForUrl(meta.from)) &&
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
  if (traversal.pending()) return true;
  if (!canGoBackToPreviousErpLocation()) return false;
  const key = getWorkspaceHistoryEntryKey();
  if (key && key === departingEntry) return true;
  markCurrentEntry(true);
  departingEntry = key;
  window.dispatchEvent(new Event("workspace:before-back"));
  window.history.back();
  return true;
}

/** Returns a one-shot scroll position captured for a workspace browser Back/Forward navigation. */
export function consumeErpScrollRestore(): number | null {
  const value = pendingScrollRestore;
  pendingScrollRestore = null;
  return value;
}

// The browser can expose the destination before popstate runs. A synchronous
// React commit still needs the exact visit's saved regions on its first paint.
export function currentVisitRegions() {
  if (!workspaceScope) return null;
  const meta = readMeta();
  if (meta?.documentId !== documentId || meta?.entryUrl !== currentRelativeUrl()) return null;
  return Array.isArray(meta.regions) ? meta.regions : null;
}

/** Opaque key for browsing-only state. Never reuse across company sessions. */
export function getWorkspaceHistoryEntryKey(): string | null {
  if (typeof window === "undefined" || !workspaceScope || !isTrackedMode(currentMode())) return null;
  const meta = readMeta();
  if (!meta?.entryId || meta.entryUrl !== currentRelativeUrl()) return null;
  return `${workspaceScope}:${meta.entryId}`;
}

/** Shared app controls and Android Back stop at the signed-in workspace boundary. */
export function requestWorkspaceBack(): boolean {
  if (traversal.pending()) return true;
  const available = canGoBackToPreviousErpLocation();
  const interrupt = backInterruption(available);
  if (interrupt) {
    interrupt();
    return true;
  }
  return goBackToPreviousErpLocation() || hasScopedWorkspaceHistory();
}
