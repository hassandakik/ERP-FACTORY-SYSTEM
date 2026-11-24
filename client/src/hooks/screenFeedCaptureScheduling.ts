// Extracted from ./use-screen-feed-state.ts
import type { ScreenFeedCaptureResult } from "./screen-feed-capture-engine";
import {
  ACTIVE_CAPTURE_MIN_GAP_MS,
  adaptiveCaptureGapMs,
  DIRTY_SETTLE_MS,
  failedCaptureBackoffMs,
  IDLE_REFRESH_MS,
  MAX_DIRTY_LATENCY_MS,
} from "./screen-feed-capture-policy";
import {
  compactFailureReason,
  loadScreenFeedCaptureEngine,
  reportCaptureFailure,
  scheduleCaptureWork,
  type ClickEvent,
} from "./loadScreenFeedCaptureEngine";
import type { screenFeedCaptureCycle } from "./screenFeedCaptureCycle";
import { flagScreenFeedDirty, type ScreenFeedRefs } from "./screenFeedRefs";

/** Per-effect state: whether the effect was torn down and the last location it saw. */
export interface ScreenFeedSession {
  disposed: boolean;
  lastObservedHref: string;
}

export interface ScreenFeedCaptureContext {
  refs: ScreenFeedRefs;
  session: ScreenFeedSession;
  tabId: string;
  clickBuffer: ClickEvent[];
  trackedScrollElements: Set<HTMLElement>;
  clearCaptureTimer: () => void;
  completeCaptureCycle: ReturnType<typeof screenFeedCaptureCycle>["completeCaptureCycle"];
}

export type MarkScreenFeedDirtyOptions = { urgent?: boolean; minGapMs?: number };

function isCaptureVisible(ctx: ScreenFeedCaptureContext) {
  return ctx.refs.watchedRef.current && document.visibilityState === "visible" && !ctx.session.disposed;
}

/** Watched, visible, alive and not already capturing. */
function canScheduleCapture(ctx: ScreenFeedCaptureContext) {
  return isCaptureVisible(ctx) && !ctx.refs.busyRef.current;
}

function scheduleAt(ctx: ScreenFeedCaptureContext, dueAt: number) {
  const { captureTimerRef, captureDueAtRef } = ctx.refs;
  if (!canScheduleCapture(ctx)) return;
  if (captureTimerRef.current && captureDueAtRef.current > 0 && captureDueAtRef.current <= dueAt) return;
  ctx.clearCaptureTimer();
  captureDueAtRef.current = dueAt;
  captureTimerRef.current = setTimeout(
    () => {
      captureTimerRef.current = null;
      captureDueAtRef.current = 0;
      runScreenFeedCaptureCycle(ctx);
    },
    Math.max(0, dueAt - Date.now())
  );
}

function effectiveMinGapMs(refs: ScreenFeedRefs) {
  return adaptiveCaptureGapMs(refs.pendingMinGapRef.current, refs.lastCaptureDurationRef.current);
}

function scheduleIdleRefresh(ctx: ScreenFeedCaptureContext) {
  if (!canScheduleCapture(ctx)) return;
  scheduleAt(ctx, (ctx.refs.lastCaptureAtRef.current || Date.now()) + IDLE_REFRESH_MS);
}

/** Record that the page changed and schedule a capture within the settle/min-gap/max-latency window. */
export function markScreenFeedDirty(ctx: ScreenFeedCaptureContext, options?: MarkScreenFeedDirtyOptions) {
  const { refs, session } = ctx;
  const now = Date.now();
  let urgent = options?.urgent ?? false;
  if (window.location.href !== session.lastObservedHref) {
    session.lastObservedHref = window.location.href;
    refs.lastSignatureRef.current = null;
    urgent = true;
  }
  const requestedMinGap = options?.minGapMs ?? ACTIVE_CAPTURE_MIN_GAP_MS;
  if (!refs.dirtyRef.current) {
    refs.dirtySinceRef.current = now;
    refs.pendingMinGapRef.current = requestedMinGap;
  } else {
    refs.pendingMinGapRef.current = Math.min(refs.pendingMinGapRef.current, requestedMinGap);
  }
  refs.dirtyRef.current = true;
  if (!canScheduleCapture(ctx)) return;
  const settleAt = urgent ? now : now + DIRTY_SETTLE_MS;
  const minGapAt = refs.lastCaptureAtRef.current + effectiveMinGapMs(refs);
  const maxLatencyAt = (refs.dirtySinceRef.current || now) + MAX_DIRTY_LATENCY_MS;
  scheduleAt(ctx, Math.max(minGapAt, Math.min(settleAt, maxLatencyAt)));
}

function finishSchedulingAfterCapture(ctx: ScreenFeedCaptureContext, failed: boolean) {
  const { refs } = ctx;
  if (!isCaptureVisible(ctx)) return;
  if (failed) {
    scheduleAt(
      ctx,
      Math.max(
        refs.lastCaptureAtRef.current + effectiveMinGapMs(refs),
        Date.now() + failedCaptureBackoffMs(refs.consecutiveFailuresRef.current)
      )
    );
  } else if (refs.dirtyRef.current) markScreenFeedDirty(ctx, { minGapMs: refs.pendingMinGapRef.current });
  else scheduleIdleRefresh(ctx);
}

function recordCaptureResult(ctx: ScreenFeedCaptureContext, result: ScreenFeedCaptureResult) {
  ctx.completeCaptureCycle(result);
  if (result.failed && isCaptureVisible(ctx)) {
    reportCaptureFailure(
      ctx.tabId,
      result.failureStage ?? "pipeline",
      result.failureReason ?? "Screen frame could not be produced or uploaded.",
      result.durationMs
    );
  }
}

function recordCapturePipelineError(ctx: ScreenFeedCaptureContext, error: unknown) {
  const { refs } = ctx;
  refs.lastCaptureAtRef.current = Date.now();
  refs.consecutiveFailuresRef.current += 1;
  flagScreenFeedDirty(refs);
  if (isCaptureVisible(ctx)) {
    reportCaptureFailure(ctx.tabId, "pipeline", compactFailureReason(error));
  }
}

function captureScreenFeedFrame(ctx: ScreenFeedCaptureContext) {
  const { refs, session } = ctx;
  if (!isCaptureVisible(ctx)) {
    refs.busyRef.current = false;
    if (refs.watchedRef.current) markScreenFeedDirty(ctx, { urgent: true });
    return;
  }
  let failed = false;
  refs.dirtyRef.current = false;
  refs.dirtySinceRef.current = 0;
  refs.pendingMinGapRef.current = ACTIVE_CAPTURE_MIN_GAP_MS;
  const expectedPath = window.location.href;
  loadScreenFeedCaptureEngine()
    .then(({ captureAndUploadScreenFrame }) =>
      captureAndUploadScreenFrame({
        fast: refs.fastModeRef.current,
        lastSignature: refs.lastSignatureRef.current,
        lastUploadedClickTs: refs.lastUploadedClickTsRef.current,
        cursor: refs.pointerRef.current,
        expectedPath,
        clicks: ctx.clickBuffer,
        scrollElements: ctx.trackedScrollElements,
        shouldContinue: () => !session.disposed && refs.watchedRef.current && document.visibilityState === "visible",
      })
    )
    .then((result) => {
      failed = result.failed;
      recordCaptureResult(ctx, result);
    })
    .catch((error) => {
      failed = true;
      recordCapturePipelineError(ctx, error);
    })
    .finally(() => {
      refs.busyRef.current = false;
      finishSchedulingAfterCapture(ctx, failed);
    });
}

/** Capture now unless an idle refresh or the minimum gap says to wait. */
export function runScreenFeedCaptureCycle(ctx: ScreenFeedCaptureContext) {
  const { refs } = ctx;
  if (!canScheduleCapture(ctx)) return;
  const now = Date.now();
  if (
    !refs.dirtyRef.current &&
    refs.lastCaptureAtRef.current &&
    now - refs.lastCaptureAtRef.current < IDLE_REFRESH_MS
  ) {
    scheduleIdleRefresh(ctx);
    return;
  }
  const minGapAt = refs.lastCaptureAtRef.current + effectiveMinGapMs(refs);
  if (refs.dirtyRef.current && refs.lastCaptureAtRef.current && now < minGapAt) {
    scheduleAt(ctx, minGapAt);
    return;
  }

  refs.busyRef.current = true;
  const interactive = refs.dirtyRef.current;
  scheduleCaptureWork(() => captureScreenFeedFrame(ctx), interactive);
}
