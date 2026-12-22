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
  resetPendingInvalidation,
  subscribers,
  type PendingInvalidation,
} from "./queryMatchesPendingInvalidation";

export const chatEventSubscribers = new Set<(event: RealtimeChatEvent) => void>();
export let debounceTimer: ReturnType<typeof setTimeout> | null = null;
export let managerRunning = false;
export let missedWhileHidden = false;
let pendingSince: number | null = null;

export function setDebounceTimer(value: ReturnType<typeof setTimeout> | null): void {
  debounceTimer = value;
}

export function setManagerRunning(value: boolean): void {
  managerRunning = value;
}

export function setMissedWhileHidden(value: boolean): void {
  missedWhileHidden = value;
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
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    missedWhileHidden = true;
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

function flushPendingInvalidation(): void {
  pendingSince = null;
  if (!pendingInvalidation.blanket && pendingInvalidation.topics.size === 0) return;
  const invalidation = pendingInvalidation;
  resetPendingInvalidation();
  invalidateActiveQueries(invalidation);
}

export function runCatchUpInvalidation(): void {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    missedWhileHidden = true;
    return;
  }

  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = null;
  pendingSince = null;
  resetPendingInvalidation();

  const blanket = createPendingInvalidation();
  blanket.blanket = true;
  invalidateActiveQueries(blanket);
}

export function handleInvalidate(message: RealtimeInvalidationMessage): void {
  // Nobody is reading a hidden tab, and people leave several open. Refetching
  // there spends a request per query on screen for a screen nobody is looking
  // at. Remember that something changed and refresh once on the way back.
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    missedWhileHidden = true;
    return;
  }

  mergePendingInvalidation(message);
  const now = Date.now();
  // No timer means no folded round is waiting (every reset path clears it).
  if (!debounceTimer || pendingSince === null) pendingSince = now;
  const delayMs = Math.max(0, Math.min(INVALIDATE_DEBOUNCE_MS, pendingSince + INVALIDATE_MAX_WAIT_MS - now));
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    flushPendingInvalidation();
  }, delayMs);
}

export function dispatchChatEvent(event: RealtimeChatEvent): void {
  if (event.type !== "typing:update") invalidateChatMetadata();
  for (const subscriber of chatEventSubscribers) subscriber(event);
}

export function handleVisibilityChange(): void {
  if (document.visibilityState !== "visible" || !missedWhileHidden) return;
  missedWhileHidden = false;
  runCatchUpInvalidation();
}
