// Extracted from ./WatchUserDialog.tsx
import { MousePointer2 } from "lucide-react";
import type { useWatchUserDialogModel } from "./WatchUserDialogModel";

export interface ScreenFeedCursor {
  x: number;
  y: number;
  ts: number;
  visible: boolean;
}

interface ScreenFeedViewport {
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  documentWidth: number;
  documentHeight: number;
  devicePixelRatio: number;
  visualScale: number;
}

interface ScreenFeedCapture {
  width: number;
  height: number;
  source: "dom" | "retry" | "fallback";
  quality: number;
  encodedBytes: number;
  durationMs: number;
  failureReason?: string | null;
}

export interface ScreenFrame {
  dataUrl: string;
  capturedAt: string;
  receivedAt?: string;
  clientCapturedAt?: string | null;
  username: string;
  clicks: Array<{ x: number; y: number; label: string; ts: number }>;
  cursor?: ScreenFeedCursor | null;
  viewport?: ScreenFeedViewport | null;
  capture?: ScreenFeedCapture | null;
}

export function WatchUserDialogSection2({
  m,
  screenFrame,
}: {
  m: ReturnType<typeof useWatchUserDialogModel>;
  screenFrame: ScreenFrame;
}) {
  return (
    <div
      className="relative shrink-0"
      style={{ width: m.displaySize.width, height: m.displaySize.height }}
      data-testid="screen-feed-frame-wrapper"
    >
      <img
        src={screenFrame.dataUrl}
        alt="Live screen of user"
        className="block w-full h-full object-contain select-none"
        draggable={false}
        data-testid="img-screen-feed"
        data-frame-viewport-width={screenFrame.viewport?.width ?? ""}
        data-frame-viewport-height={screenFrame.viewport?.height ?? ""}
        data-frame-viewport-scroll-x={screenFrame.viewport?.scrollX ?? ""}
        data-frame-viewport-scroll-y={screenFrame.viewport?.scrollY ?? ""}
        data-frame-viewport-visual-scale={screenFrame.viewport?.visualScale ?? ""}
        data-frame-captured-at={screenFrame.capturedAt}
      />
      {m.cursorVisible && m.cursor && (
        <div
          className="absolute pointer-events-none drop-shadow-md"
          style={{
            left: `${m.cursor.x * 100}%`,
            top: `${m.cursor.y * 100}%`,
            transform: "translate(-2px, -2px)",
          }}
          data-testid="screen-feed-cursor"
        >
          <MousePointer2 className="h-5 w-5 fill-white text-black" />
        </div>
      )}
      {m.recentClicks.map((click, index) => {
        const opacity = Math.max(0, 1 - (m.tick - click.ts) / 4000);
        return (
          <div
            key={`${click.ts}-${index}`}
            title={click.label}
            style={{
              position: "absolute",
              left: `${click.x * 100}%`,
              top: `${click.y * 100}%`,
              transform: "translate(-50%, -50%)",
              opacity,
              pointerEvents: "none",
            }}
          >
            <span className="relative flex h-5 w-5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-5 w-5 bg-orange-500 border-2 border-white" />
            </span>
          </div>
        );
      })}
    </div>
  );
}
