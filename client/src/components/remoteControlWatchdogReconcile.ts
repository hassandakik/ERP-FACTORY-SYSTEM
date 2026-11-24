// Extracted from ./RemoteControlSessionWatchdog.tsx
import type { RefObject } from "react";
import {
  RemoteControllerRequestError,
  remoteControllerRequestJson,
  type RemoteControllerSessionView,
  type useRemoteControllerSession,
} from "@/components/RemoteControllerSessionContext";

interface SessionPayload {
  session?: RemoteControllerSessionView | null;
  code?: string;
  message?: string;
}

export type WatchdogState = "idle" | "waiting" | "starting" | "ready" | "error";

type ControllerSession = ReturnType<typeof useRemoteControllerSession>;
type WatchdogTarget = NonNullable<ControllerSession["target"]>;

const HEARTBEAT_INTERVAL_MS = 5000;
const CONFLICT_RETRY_BASE_MS = 15000;
const CONFLICT_RETRY_MAX_MS = 60000;

export interface WatchdogReconcileContext {
  target: WatchdogTarget;
  session: ControllerSession["session"];
  isCancelled: () => boolean;
  lastHeartbeatRef: RefObject<number>;
  nextStartAttemptAtRef: RefObject<number>;
  conflictCountRef: RefObject<number>;
  adoptSession: ControllerSession["adoptSession"];
  refreshSession: ControllerSession["refreshSession"];
  setState: (state: WatchdogState) => void;
  setMessage: (message: string | null) => void;
  t: (value: string) => string;
}

/** Keep an active session bound to the selected tab alive with a periodic heartbeat. */
async function keepSessionAlive(ctx: WatchdogReconcileContext, session: RemoteControllerSessionView) {
  ctx.conflictCountRef.current = 0;
  ctx.nextStartAttemptAtRef.current = 0;
  ctx.setState("ready");
  ctx.setMessage(null);

  if (Date.now() - ctx.lastHeartbeatRef.current < HEARTBEAT_INTERVAL_MS) return;
  ctx.lastHeartbeatRef.current = Date.now();
  try {
    const heartbeat = await remoteControllerRequestJson<SessionPayload>(
      `/api/screen-feed/control/sessions/${encodeURIComponent(session.id)}/heartbeat`,
      { method: "POST", body: JSON.stringify({}) }
    );
    if (!ctx.isCancelled() && heartbeat.session) ctx.adoptSession(heartbeat.session);
  } catch (error) {
    if (ctx.isCancelled()) return;
    ctx.adoptSession(null);
    ctx.setState("waiting");
    ctx.setMessage(error instanceof Error ? ctx.t(error.message) : ctx.t("Reconnecting the support session."));
    void ctx.refreshSession().catch(() => undefined);
  }
}

/** A conflict (tab unavailable or already controlled) backs off exponentially; other failures retry later. */
function handleStartFailure(ctx: WatchdogReconcileContext, error: unknown) {
  const { t } = ctx;
  const code = error instanceof RemoteControllerRequestError ? (error.code ?? "") : "";
  const status = error instanceof RemoteControllerRequestError ? error.status : 0;
  if (status === 409 && ["TARGET_TAB_UNAVAILABLE", "TARGET_ALREADY_CONTROLLED", "SESSION_INACTIVE"].includes(code)) {
    ctx.conflictCountRef.current += 1;
    const retryDelay = Math.min(
      CONFLICT_RETRY_MAX_MS,
      CONFLICT_RETRY_BASE_MS * 2 ** Math.min(ctx.conflictCountRef.current - 1, 2)
    );
    ctx.nextStartAttemptAtRef.current = Date.now() + retryDelay;
    ctx.setState("waiting");
    ctx.setMessage(
      code === "TARGET_ALREADY_CONTROLLED"
        ? t("Another controller already owns this support session.")
        : t("Waiting for the selected employee ERP tab to register for control.")
    );
    void ctx.refreshSession().catch(() => undefined);
    return;
  }
  ctx.nextStartAttemptAtRef.current = Date.now() + CONFLICT_RETRY_BASE_MS;
  ctx.setState("error");
  ctx.setMessage(error instanceof Error ? t(error.message) : t("Unable to prepare remote control."));
}

/** Start a 15-minute control session for the selected tab. */
async function startControlSession(ctx: WatchdogReconcileContext) {
  const { target } = ctx;
  try {
    const started = await remoteControllerRequestJson<SessionPayload>("/api/screen-feed/control/sessions", {
      method: "POST",
      body: JSON.stringify({
        targetUserId: target.userId,
        targetUsername: target.username,
        tabId: target.tabId,
        durationMinutes: 15,
      }),
    });
    if (ctx.isCancelled()) return;
    if (
      started.session?.id &&
      started.session.targetUserId === target.userId &&
      started.session.targetTabId === target.tabId
    ) {
      ctx.conflictCountRef.current = 0;
      ctx.nextStartAttemptAtRef.current = 0;
      ctx.lastHeartbeatRef.current = Date.now();
      ctx.adoptSession(started.session);
      ctx.setState("ready");
      ctx.setMessage(null);
      return;
    }
    throw new Error(ctx.t("Remote control session did not bind to the selected ERP tab."));
  } catch (error) {
    if (ctx.isCancelled()) return;
    handleStartFailure(ctx, error);
  }
}

/** One watchdog pass: heartbeat a bound session, or (re)start one once any back-off has passed. */
export async function reconcileControlSession(ctx: WatchdogReconcileContext): Promise<void> {
  const { session, target } = ctx;
  const boundToSelectedTab =
    session?.id &&
    session.status === "active" &&
    session.targetUserId === target.userId &&
    session.targetTabId === target.tabId;
  if (boundToSelectedTab && session) {
    await keepSessionAlive(ctx, session);
    return;
  }

  if (Date.now() < ctx.nextStartAttemptAtRef.current) {
    ctx.setState("waiting");
    return;
  }

  ctx.setState("starting");
  await startControlSession(ctx);
}
