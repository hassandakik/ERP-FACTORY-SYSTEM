// Extracted from ./RemoteMouseControlTarget.tsx
import type { Dispatch, RefObject, SetStateAction } from "react";
import {
  applyRemoteMouseCommand,
  type RemoteMouseCommandView,
  type RemoteMouseExecutionResult,
} from "@/hooks/remote-mouse-control-policy";
import { installRemoteControlSurfaceCoverage } from "@/hooks/remote-control-surface-coverage";
import {
  requestRemoteControlRealtime,
  subscribeRemoteControlRealtime,
  subscribeRemoteControlRealtimeReady,
} from "@/lib/remote-control-session-transport";

export interface RemotePointerState {
  x: number;
  y: number;
  visible: boolean;
  clickPulse: number;
}

const MAX_COMMAND_AGE_MS = 8000;
const MAX_SEEN_COMMANDS = 256;

function parseFrameViewport(value: unknown): RemoteMouseCommandView["frameViewport"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const viewport = value as Record<string, unknown>;
  if (
    typeof viewport.width !== "number" ||
    typeof viewport.height !== "number" ||
    typeof viewport.scrollX !== "number" ||
    typeof viewport.scrollY !== "number" ||
    typeof viewport.visualScale !== "number"
  )
    return undefined;
  return {
    width: viewport.width,
    height: viewport.height,
    scrollX: viewport.scrollX,
    scrollY: viewport.scrollY,
    visualScale: viewport.visualScale,
  };
}

function isRemoteMouseCommandType(type: unknown): boolean {
  return type === "pointer-move" || type === "click" || type === "scroll";
}

function parseCommand(value: unknown): RemoteMouseCommandView | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const command = value as Partial<RemoteMouseCommandView>;
  if (
    !command.id ||
    !command.sessionId ||
    !isRemoteMouseCommandType(command.type) ||
    typeof command.x !== "number" ||
    typeof command.y !== "number" ||
    typeof command.sequence !== "number"
  )
    return null;
  return { ...command, frameViewport: parseFrameViewport(command.frameViewport) } as RemoteMouseCommandView;
}

async function reportCommandResult(
  sessionId: string,
  tabId: string,
  commandId: string,
  result: RemoteMouseExecutionResult
): Promise<void> {
  try {
    await requestRemoteControlRealtime({
      type: "remote-control:mouse-result",
      sessionId,
      tabId,
      commandId,
      status: result.status,
      reason: result.reason,
    });
  } catch {
    // Session heartbeat/reconnect will reconcile transport state.
  }
}

export interface RemoteMouseTargetBindings {
  sessionId: string;
  tabId: string;
  seenCommandIdsRef: RefObject<Set<string>>;
  lastSequenceRef: RefObject<number>;
  keyboardEnabledRef: RefObject<boolean>;
  setPointer: Dispatch<SetStateAction<RemotePointerState>>;
}

const hidePointer = (current: RemotePointerState): RemotePointerState => ({ ...current, visible: false });

/** Record a new command id/sequence; false for a replayed or out-of-order command. */
function acceptCommand(bindings: RemoteMouseTargetBindings, command: RemoteMouseCommandView): boolean {
  const { seenCommandIdsRef, lastSequenceRef } = bindings;
  if (seenCommandIdsRef.current.has(command.id) || command.sequence <= lastSequenceRef.current) return false;

  seenCommandIdsRef.current.add(command.id);
  lastSequenceRef.current = Math.max(lastSequenceRef.current, command.sequence);
  if (seenCommandIdsRef.current.size > MAX_SEEN_COMMANDS) {
    const first = seenCommandIdsRef.current.values().next().value;
    if (first) seenCommandIdsRef.current.delete(first);
  }
  return true;
}

function isStaleCommand(command: RemoteMouseCommandView): boolean {
  const createdAt = command.createdAt ? new Date(command.createdAt).getTime() : Date.now();
  return !Number.isFinite(createdAt) || Date.now() - createdAt > MAX_COMMAND_AGE_MS;
}

function handleCommand(bindings: RemoteMouseTargetBindings, value: unknown) {
  const { sessionId, tabId } = bindings;
  const command = parseCommand(value);
  if (!command || command.sessionId !== sessionId) return;

  if (!acceptCommand(bindings, command)) {
    void reportCommandResult(sessionId, tabId, command.id, {
      status: "ignored",
      reason: "duplicate-command",
      clientX: 0,
      clientY: 0,
    });
    return;
  }

  if (isStaleCommand(command)) {
    void reportCommandResult(sessionId, tabId, command.id, {
      status: "ignored",
      reason: "stale-command",
      clientX: 0,
      clientY: 0,
    });
    return;
  }

  const result = applyRemoteMouseCommand(command, document, window, {
    keyboardEnabled: bindings.keyboardEnabledRef.current,
  });
  bindings.setPointer((current) => ({
    x: result.clientX,
    y: result.clientY,
    visible: true,
    clickPulse: command.type === "click" ? current.clickPulse + 1 : current.clickPulse,
  }));
  void reportCommandResult(sessionId, tabId, command.id, result);
}

/** Bind this tab as the session's mouse target and execute its commands until the teardown runs. */
export function startRemoteMouseTarget(bindings: RemoteMouseTargetBindings): () => void {
  const { sessionId, tabId, setPointer } = bindings;
  const uninstallSurfaceCoverage = installRemoteControlSurfaceCoverage();
  let closed = false;
  const bind = () => {
    if (closed) return;
    void requestRemoteControlRealtime({
      type: "remote-control:bind-mouse-target",
      sessionId,
      tabId,
    }).catch(() => {
      if (!closed) setPointer(hidePointer);
    });
  };

  const unsubscribeMessages = subscribeRemoteControlRealtime((message) => {
    if (message.type === "remote-control:mouse-command" && !closed) handleCommand(bindings, message.command);
  });
  const unsubscribeReady = subscribeRemoteControlRealtimeReady((ready) => {
    if (ready) bind();
    else if (!closed) setPointer(hidePointer);
  });
  bind();

  return () => {
    closed = true;
    uninstallSurfaceCoverage();
    unsubscribeMessages();
    unsubscribeReady();
    setPointer(hidePointer);
  };
}
