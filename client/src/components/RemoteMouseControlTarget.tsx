import { useEffect, useRef, useState } from "react";
import type { RemoteControlSessionView } from "@/hooks/use-remote-control-session";
import { startRemoteMouseTarget, type RemotePointerState } from "./remoteMouseTargetSession";

function RemoteMousePointer({ pointer }: { pointer: RemotePointerState }) {
  return (
    <div
      className="pointer-events-none fixed z-2147483646"
      style={{ left: pointer.x, top: pointer.y, transform: "translate(-2px, -2px)" }}
      aria-hidden="true"
      data-screenfeed-ignore="true"
      data-testid="remote-support-mouse-pointer"
    >
      <div className="relative h-5 w-5">
        <svg viewBox="0 0 24 24" className="h-5 w-5 drop-shadow-sm" fill="none" aria-hidden="true">
          <path
            d="M4 3.5v14.8l4.2-4.1 2.8 6.3 3-1.4-2.8-6.1h5.9L4 3.5Z"
            fill="white"
            stroke="black"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
        {pointer.clickPulse > 0 && (
          <span
            key={pointer.clickPulse}
            className="absolute -start-2 -top-2 h-7 w-7 animate-ping rounded-full border-2 border-primary/80"
          />
        )}
      </div>
    </div>
  );
}

export function RemoteMouseControlTarget({
  session,
  tabId,
}: {
  session: RemoteControlSessionView | null;
  tabId: string;
}) {
  const [pointer, setPointer] = useState<RemotePointerState>({ x: 0.5, y: 0.5, visible: false, clickPulse: 0 });
  const seenCommandIdsRef = useRef(new Set<string>());
  const lastSequenceRef = useRef(0);

  const sessionId = session?.id ?? null;
  const targetTabId = session?.targetTabId ?? null;
  const mouseEnabled = !!session?.capabilities.mouse;
  const keyboardEnabled = !!session?.capabilities.keyboard;
  const keyboardEnabledRef = useRef(keyboardEnabled);

  useEffect(() => {
    keyboardEnabledRef.current = keyboardEnabled;
  }, [keyboardEnabled]);

  useEffect(() => {
    seenCommandIdsRef.current.clear();
    lastSequenceRef.current = 0;
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !mouseEnabled || targetTabId !== tabId) {
      setPointer((current) => ({ ...current, visible: false }));
      return;
    }

    return startRemoteMouseTarget({
      sessionId,
      tabId,
      seenCommandIdsRef,
      lastSequenceRef,
      keyboardEnabledRef,
      setPointer,
    });
  }, [mouseEnabled, sessionId, tabId, targetTabId]);

  if (!sessionId || !mouseEnabled || !pointer.visible) return null;

  return <RemoteMousePointer pointer={pointer} />;
}
