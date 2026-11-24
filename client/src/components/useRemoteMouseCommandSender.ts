// Extracted from ./useRemoteMouseCommandQueue.ts
import { useCallback, useEffect } from "react";
import {
  clearRemoteControlRateLimit,
  decideRemoteControlCommand,
  remoteControlSendDelayMs,
} from "@/hooks/remote-control-command-flow";
import { parseFrameViewportFromDataset } from "@/hooks/remote-mouse-control-policy";
import { requestRemoteControlRealtime } from "@/lib/remote-control-session-transport";
import { handleMouseCommandError } from "./remoteMouseCommandErrors";
import type { MouseCommandPayload, useRemoteMouseControlSession } from "./useRemoteMouseControlSession";

type MouseSession = Awaited<ReturnType<typeof useRemoteMouseControlSession>>;

/** Sends one command after the rate gate allows it, and queues commands in order behind the tail. */
export function useRemoteMouseCommandSender({
  activeSessionIdRef,
  commandTailRef,
  controlEnabled,
  rateGateRef,
  refreshSession,
  screenImage,
  sessionId,
  setError,
  setPasswordOpen,
  t,
}: Pick<
  MouseSession,
  | "activeSessionIdRef"
  | "commandTailRef"
  | "controlEnabled"
  | "rateGateRef"
  | "refreshSession"
  | "screenImage"
  | "sessionId"
  | "setError"
  | "setPasswordOpen"
  | "t"
>) {
  const sendCommandNow = useCallback(
    async (payload: MouseCommandPayload, expectedSessionId: string) => {
      if (activeSessionIdRef.current !== expectedSessionId) return;
      const decision = decideRemoteControlCommand({ kind: payload.type, gate: rateGateRef.current, now: Date.now() });
      if (decision === "supersede") return;
      if (decision === "defer") {
        const delay = remoteControlSendDelayMs(rateGateRef.current, Date.now());
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        if (activeSessionIdRef.current !== expectedSessionId) return;
      }

      try {
        await requestRemoteControlRealtime({
          type: "remote-control:mouse-command",
          sessionId: expectedSessionId,
          command: payload,
        });
        rateGateRef.current = clearRemoteControlRateLimit(rateGateRef.current);
      } catch (requestError) {
        if (activeSessionIdRef.current !== expectedSessionId) return;
        handleMouseCommandError(requestError, { rateGateRef, setPasswordOpen, refreshSession, setError, t });
      }
    },
    [refreshSession, t, activeSessionIdRef, rateGateRef, setError, setPasswordOpen]
  );

  const enqueueOrderedCommand = useCallback(
    (payload: MouseCommandPayload) => {
      if (!sessionId || !controlEnabled) return;
      const expectedSessionId = sessionId;
      const frameViewport = screenImage ? parseFrameViewportFromDataset(screenImage.dataset) : undefined;
      const command: MouseCommandPayload = frameViewport ? { ...payload, frameViewport } : payload;
      commandTailRef.current = commandTailRef.current
        .catch(() => undefined)
        .then(() => sendCommandNow(command, expectedSessionId));
    },
    [controlEnabled, screenImage, sendCommandNow, sessionId, commandTailRef]
  );

  return { sendCommandNow, enqueueOrderedCommand };
}

/** Coalesced pointer moves: only the latest point is sent, one at a time, behind the command tail. */
export function useRemotePointerDrain({
  activeSessionIdRef,
  commandTailRef,
  controlEnabled,
  pointerLatestRef,
  pointerQueueActiveRef,
  pointerQueueSessionRef,
  pointerTimerRef,
  schedulePointerDrainRef,
  sendCommandNow,
  sessionId,
}: Pick<
  MouseSession,
  | "activeSessionIdRef"
  | "commandTailRef"
  | "controlEnabled"
  | "pointerLatestRef"
  | "pointerQueueActiveRef"
  | "pointerQueueSessionRef"
  | "pointerTimerRef"
  | "schedulePointerDrainRef"
  | "sessionId"
> & { sendCommandNow: (payload: MouseCommandPayload, expectedSessionId: string) => Promise<void> }) {
  const schedulePointerDrain = useCallback(() => {
    if (!sessionId || !controlEnabled || pointerQueueActiveRef.current || !pointerLatestRef.current) return;
    const expectedSessionId = sessionId;
    pointerQueueActiveRef.current = true;
    pointerQueueSessionRef.current = expectedSessionId;
    const nextTail = commandTailRef.current
      .catch(() => undefined)
      .then(async () => {
        if (activeSessionIdRef.current !== expectedSessionId) return;
        const point = pointerLatestRef.current;
        pointerLatestRef.current = null;
        if (point) await sendCommandNow({ type: "pointer-move", ...point }, expectedSessionId);
      });
    commandTailRef.current = nextTail;
    void nextTail.finally(() => {
      if (pointerQueueSessionRef.current !== expectedSessionId) return;
      pointerQueueActiveRef.current = false;
      pointerQueueSessionRef.current = null;
      if (pointerLatestRef.current && activeSessionIdRef.current === expectedSessionId)
        schedulePointerDrainRef.current();
    });
  }, [
    controlEnabled,
    sendCommandNow,
    sessionId,
    activeSessionIdRef,
    commandTailRef,
    pointerLatestRef,
    pointerQueueActiveRef,
    pointerQueueSessionRef,
    schedulePointerDrainRef,
  ]);

  useEffect(() => {
    schedulePointerDrainRef.current = schedulePointerDrain;
  }, [schedulePointerDrain, schedulePointerDrainRef]);

  const flushPointer = useCallback(() => {
    pointerTimerRef.current = null;
    schedulePointerDrain();
  }, [schedulePointerDrain, pointerTimerRef]);

  return { flushPointer };
}
