// Extracted from ./use-ws-invalidation.ts
import { invalidateBandwidthReadCaches } from "@/lib/bandwidthInvalidationPolicy";
import type { RealtimeInvalidationMessage } from "@shared/realtimeInvalidation";
import type { RealtimeChatEvent } from "@shared/realtimeChat";
import {
  INVALIDATE_DEBOUNCE_MS,
  INVALIDATE_MAX_WAIT_MS,
  bandwidthScopeFor,
  createPendingInvalidation,
  mergePendingInvalidation,
  pendingInvalidation,
  queryMatchesPendingInvalidation,
  replacePendingInvalidation,
  resetPendingInvalidation,
  subscribers,
  type PendingInvalidation,
} from "./queryMatchesPendingInvalidation";

export const chatEventSubscribers = new Set<(event: RealtimeChatEvent) => void>();
export let debounceTimer: ReturnType<typeof setTimeout> | null = null;
export let managerRunning = false;
let pendingSince: number | null = null;

/**
 * The Factory topic covers every Factory screen, and bale scanning announces it
 * several times a minute from many devices. Other tabs repeat a Factory refresh
 * at most this often; the first change after a quiet moment is still shown at once.
 */
export const FACTORY_REFRESH_MIN_INTERVAL_MS = 5_000;
let lastFactoryRefreshAt: number | null = null;

// What a hidden tab still owes on return, besides the topics kept in pendingInvalidation.
let catchUpDeferred = false;
let chatMissedWhileHidden = false;

function isTabHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

export function setManagerRunning(value: boolean): void {
  managerRunning = value;
}

function clearPendingRound(): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = null;
  pendingSince = null;
}

/** Forget everything waiting to be refreshed (manager start/stop, company switch). */
export function resetInvalidationDispatch(): void {
  clearPendingRound();
  resetPendingInvalidation();
  lastFactoryRefreshAt = null;
  catchUpDeferred = false;
  chatMissedWhileHidden = false;
}

function scheduleFlush(delayMs: number): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    clearPendingRound();
    // The tab was hidden meanwhile: keep the topics for the way back.
    if (!isTabHidden()) flushPendingInvalidation(false);
  }, delayMs);
}

function invalidateActiveQueries(invalidation: PendingInvalidation): void {
  if (!managerRunning) return;

  // Must run before the refetch below: a cached snapshot would otherwise answer
  // it without a request, and the screen would keep the pre-write numbers until
  // the entry expired on its own.
  invalidateBandwidthReadCaches(bandwidthScopeFor(invalidation));

  for (const queryClient of subscribers.keys()) {
    void queryClient.invalidateQueries(
      {
        refetchType: "active",
        predicate: (query) => queryMatchesPendingInvalidation(query, invalidation),
      },
      // A realtime signal can arrive while a request is already on its way.
      // Let that request land instead of aborting and duplicating the work.
      { cancelRefetch: false }
    );
  }
}

function invalidateChatMetadata(): void {
  if (!managerRunning) return;
  if (isTabHidden()) {
    chatMissedWhileHidden = true;
    return;
  }

  // The unread-count snapshot is cached for the same reason and by the same
  // guard, and a message from someone else never clears it locally.
  invalidateBandwidthReadCaches("live");

  for (const queryClient of subscribers.keys()) {
    void queryClient.invalidateQueries(
      {
        refetchType: "active",
        predicate: (query) => {
          const key = query.queryKey[0];
          return key === "/api/chat/users" || key === "/api/chat/unread-count";
        },
      },
      { cancelRefetch: false }
    );
  }
}

/** Holds the Factory part of a round back when Factory was refreshed moments ago; the rest goes out now. */
function holdBackRecentFactoryRefresh(invalidation: PendingInvalidation): void {
  if (invalidation.blanket || !invalidation.topics.has("factory") || lastFactoryRefreshAt === null) return;
  const waitMs = lastFactoryRefreshAt + FACTORY_REFRESH_MIN_INTERVAL_MS - Date.now();
  if (waitMs <= 0) return;

  invalidation.topics.delete("factory");
  const held = createPendingInvalidation();
  held.topics.add("factory");
  held.hasUnscopedLocation = true;
  replacePendingInvalidation(held);
  scheduleFlush(waitMs);
}

function flushPendingInvalidation(includeRecentFactory: boolean): void {
  const invalidation = pendingInvalidation;
  resetPendingInvalidation();
  if (!includeRecentFactory) holdBackRecentFactoryRefresh(invalidation);
  if (!invalidation.blanket && invalidation.topics.size === 0) return;
  if (invalidation.blanket || invalidation.topics.has("factory")) lastFactoryRefreshAt = Date.now();
  invalidateActiveQueries(invalidation);
}

export function runCatchUpInvalidation(): void {
  if (isTabHidden()) {
    catchUpDeferred = true;
    return;
  }

  clearPendingRound();
  const blanket = createPendingInvalidation();
  blanket.blanket = true;
  replacePendingInvalidation(blanket);
  flushPendingInvalidation(true);
}

export function handleInvalidate(message: RealtimeInvalidationMessage): void {
  mergePendingInvalidation(message);
  // Nobody is reading a hidden tab, and people leave several open. Refetching
  // there spends a request per query on screen for a screen nobody is looking
  // at. Remember what changed and refresh just that, once, on the way back.
  if (isTabHidden()) return;

  const now = Date.now();
  // No timer means no folded round is waiting (every reset path clears it).
  if (!debounceTimer || pendingSince === null) pendingSince = now;
  scheduleFlush(Math.max(0, Math.min(INVALIDATE_DEBOUNCE_MS, pendingSince + INVALIDATE_MAX_WAIT_MS - now)));
}

export function dispatchChatEvent(event: RealtimeChatEvent): void {
  if (event.type !== "typing:update") invalidateChatMetadata();
  for (const subscriber of chatEventSubscribers) subscriber(event);
}

export function handleVisibilityChange(): void {
  if (isTabHidden()) return;
  const catchUp = catchUpDeferred;
  const chatMissed = chatMissedWhileHidden;
  catchUpDeferred = false;
  chatMissedWhileHidden = false;

  // A reconnect while hidden may have lost messages, so only a full refresh is safe.
  if (catchUp) {
    runCatchUpInvalidation();
    return;
  }
  clearPendingRound();
  flushPendingInvalidation(true);
  if (chatMissed) invalidateChatMetadata();
}
